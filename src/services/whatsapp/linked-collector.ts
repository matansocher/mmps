import makeWASocket, { type Contact, DisconnectReason, jidNormalizedUser, type WAMessage, WAMessageStatus } from 'baileys';
import { setTimeout as delay } from 'node:timers/promises';
import { Logger } from '@core/utils';
import { loadReadyWhatsAppAuth, WHATSAPP_SOCKET_OPTIONS, type WhatsAppAuth } from './auth';
import { contactUpdate, createContactRecorder, groupUpdate, messageSenderUpdate } from './linked-contacts';
import { normalizeLinkedMessage } from './linked-message';
import { getSentMessage, setActiveSocket } from './linked-sender';
import { toVoiceNote } from './linked-voice';
import type { WhatsAppContactUpdate, WhatsAppDigestMessage, WhatsAppVoiceNote } from './types';

const logger = new Logger('whatsapp:collector');
type StoreMessage = (message: WhatsAppDigestMessage) => Promise<unknown>;
type Notify = (text: string) => Promise<void>;
type HandleVoiceNote = (voiceNote: WhatsAppVoiceNote) => Promise<void>;
let addressBookSynced = false;
type RecordContacts = ReturnType<typeof createContactRecorder>;

async function listen(auth: WhatsAppAuth, signal: AbortSignal, store: StoreMessage, recordContacts: RecordContacts, handleVoiceNote: HandleVoiceNote, notify: Notify): Promise<boolean> {
  const socket = makeWASocket({ ...WHATSAPP_SOCKET_OPTIONS, auth: auth.state, getMessage: async ({ id }) => getSentMessage(id) });
  const names = new Map<string, string>();
  const pending = new Set<Promise<void>>();
  let opened = false;
  let invalid = false;
  let writeAlertSent = false;
  const onStop = () => void socket.end(undefined).catch(() => logger.warn('Could not close the linked socket cleanly.'));
  const track = (work: Promise<void>) => {
    pending.add(work);
    void work.finally(() => pending.delete(work));
  };
  const saveContacts = (updates: (WhatsAppContactUpdate | undefined)[]) => {
    track(recordContacts(updates).catch(() => logger.warn('Could not save WhatsApp contacts.')));
  };
  // The address book only arrives with history sync, which is disabled, so request a full copy of it.
  const syncAddressBook = async () => {
    if (addressBookSynced) return;
    try {
      await auth.state.keys.set({ 'app-state-sync-version': { critical_unblock_low: null } });
      await socket.resyncAppState(['critical_unblock_low'], false);
      addressBookSynced = true;
    } catch {
      logger.warn('WhatsApp address book unavailable; contacts will be learned from incoming messages.');
    }
  };
  const contacts = (batch: Partial<Contact>[]) => {
    for (const contact of batch) {
      const name = contact.name || contact.notify || contact.verifiedName;
      if (name) for (const id of [contact.id, contact.lid, contact.phoneNumber]) if (id) names.set(jidNormalizedUser(id), name);
    }
    saveContacts(batch.map(contactUpdate));
  };
  const chats = (batch: { id?: string | null; name?: string | null; subject?: string | null }[]) => {
    for (const chat of batch) {
      const name = chat.name || chat.subject;
      if (chat.id && name) names.set(chat.id, name);
    }
  };
  const groups = (batch: { id?: string; subject?: string }[]) => {
    chats(batch);
    saveContacts(batch.map(groupUpdate));
  };
  async function collect(batch: WAMessage[]) {
    saveContacts(batch.map(messageSenderUpdate));
    for (const item of batch) {
      const message = normalizeLinkedMessage(item, names);
      if (!message) continue;
      if (!message.fromOwner && item.pushName && !message.chatId.endsWith('@g.us') && !names.has(message.chatId)) names.set(message.chatId, item.pushName);
      for (let attempt = 0; ; attempt++) {
        try {
          await store(message);
          const voiceNote = toVoiceNote(item, message, socket);
          // Not awaited, so a slow transcription never holds back other messages.
          if (voiceNote) track(handleVoiceNote(voiceNote).catch(() => logger.error('Could not transcribe a WhatsApp voice note.')));
          break;
        } catch {
          if (attempt < 2) {
            await delay(1000 * (attempt + 1));
            continue;
          }
          logger.error('A message could not be stored; the WhatsApp digest may be incomplete.');
          if (!writeAlertSent) {
            writeAlertSent = true;
            await notify('Some WhatsApp messages could not be saved. The digest may be incomplete.');
          }
          break;
        }
      }
    }
  }
  socket.ev.on('contacts.upsert', contacts);
  socket.ev.on('contacts.update', contacts);
  socket.ev.on('groups.upsert', groups);
  socket.ev.on('groups.update', groups);
  socket.ev.on('chats.upsert', chats);
  socket.ev.on('chats.update', chats);
  socket.ev.on('messages.upsert', ({ messages }) => {
    track(collect(messages).catch(() => logger.error('Processing a batch of WhatsApp messages failed.')));
  });
  socket.ev.on('messages.update', (updates) => {
    for (const { key, update } of updates) {
      if (update.status === WAMessageStatus.ERROR && getSentMessage(key.id)) track(notify('WhatsApp rejected a message you sent from here. Open the chat in WhatsApp to check it.'));
    }
  });
  socket.ev.on('creds.update', () => {
    track(
      auth.saveCreds().catch(() => {
        logger.error('Failed to persist WhatsApp credentials; disconnecting.');
        onStop();
      }),
    );
  });
  try {
    await new Promise<void>((resolve) => {
      socket.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
        if (qr) {
          invalid = true;
          onStop();
        }
        if (connection === 'open') {
          opened = true;
          setActiveSocket(socket);
          logger.log('Linked device connected.');
          track(syncAddressBook());
          track(
            (async () => {
              try {
                groups(Object.values(await socket.groupFetchAllParticipating()));
              } catch {
                logger.warn('Group names unavailable; using per-chat labels.');
              }
            })(),
          );
        }
        if (connection === 'close') {
          setActiveSocket(null);
          const error = lastDisconnect?.error;
          const code = error && 'output' in error ? error.output.statusCode : undefined;
          invalid ||= code === DisconnectReason.loggedOut || code === DisconnectReason.multideviceMismatch;
          resolve();
        }
      });
      signal.addEventListener('abort', onStop, { once: true });
      if (signal.aborted) onStop();
    });
  } finally {
    setActiveSocket(null);
    signal.removeEventListener('abort', onStop);
    await Promise.allSettled(pending);
  }
  if (invalid) {
    await auth.invalidate();
    logger.warn('Linked session invalidated; pairing required.');
    await notify('WhatsApp is no longer linked. Run npm run whatsapp:pair in the Heroku console. Digests may be incomplete until collection resumes.');
  } else if (!signal.aborted) {
    logger.warn('WhatsApp connection closed; retrying.');
  }
  return opened;
}

export function startLinkedCollector(store: StoreMessage, storeContacts: (contacts: WhatsAppContactUpdate[]) => Promise<void>, handleVoiceNote: HandleVoiceNote, notify: Notify): () => Promise<void> {
  const stop = new AbortController();
  const recordContacts = createContactRecorder(storeContacts);
  const safeNotify: Notify = async (message) => {
    try {
      await notify(message);
    } catch {
      logger.error('Could not send the WhatsApp collector alert.');
    }
  };
  const run = async () => {
    let failures = 0;
    while (!stop.signal.aborted) {
      const lease = new AbortController();
      const signal = AbortSignal.any([stop.signal, lease.signal]);
      let auth: WhatsAppAuth | null = null;
      try {
        auth = await loadReadyWhatsAppAuth(() => lease.abort());
        if (auth && !signal.aborted) {
          const opened = await listen(auth, signal, store, recordContacts, handleVoiceNote, safeNotify);
          failures = opened ? 0 : failures + 1;
        }
      } catch {
        failures++;
        logger.error('Cannot start WhatsApp collection. Check MongoDB and the session encryption key.');
      } finally {
        if (auth) await auth.release().catch(() => logger.error('Failed to release WhatsApp session lease.'));
      }
      if (failures === 3) {
        await safeNotify('WhatsApp collection is offline. Check MongoDB, the encryption key and the linked device; the digest may be incomplete.');
        failures++;
      }
      try {
        await delay(auth ? Math.min(60_000, 3000 * 2 ** Math.min(failures, 5)) : 15_000, undefined, { signal: stop.signal });
      } catch (err) {
        if (!stop.signal.aborted) throw err;
      }
    }
  };
  const running = run();
  return async () => {
    stop.abort();
    await running;
  };
}
