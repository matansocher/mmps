import { DisconnectReason, makeWASocket } from 'baileys';
import { stderr, stdin, stdout } from 'node:process';
import qrcode from 'qrcode-terminal';
import { closeMongoConnections } from '@core/mongo';
import { acquireWhatsAppPairingAuth, WHATSAPP_SOCKET_OPTIONS } from './auth';
import type { WhatsAppAuth } from './auth';

async function pairSocket(auth: WhatsAppAuth, signal: AbortSignal): Promise<'open' | 'restart'> {
  signal.throwIfAborted();
  const socket = makeWASocket({ ...WHATSAPP_SOCKET_OPTIONS, auth: auth.state });
  let opened = false;
  let failed = false;
  let stop: () => void;
  try {
    return await new Promise<'open' | 'restart'>((resolve, reject) => {
      stop = () => {
        void socket.end(undefined).catch(reject);
      };
      signal.addEventListener('abort', stop, { once: true });
      socket.ev.on('creds.update', () => {
        void auth.saveCreds().catch(() => {
          failed = true;
          stop();
        });
      });
      socket.ev.on('connection.update', ({ qr, connection, lastDisconnect }) => {
        if (qr && !signal.aborted) qrcode.generate(qr, { small: true }, (image: string) => stdout.write(`${image}\n`));
        if (connection === 'open') {
          opened = true;
          stop();
        }
        if (connection !== 'close') return;
        const error = lastDisconnect?.error as { readonly output?: { readonly statusCode?: number } };
        if (signal.aborted || failed) reject(new Error('Pairing interrupted'));
        else if (error?.output?.statusCode === DisconnectReason.restartRequired) resolve('restart');
        else if (opened && !error) resolve('open');
        else reject(new Error('Pairing disconnected'));
      });
    });
  } finally {
    signal.removeEventListener('abort', stop);
    await socket.end(undefined);
  }
}

export async function pairWhatsApp(): Promise<void> {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error('Pairing requires an interactive terminal');
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = setTimeout(abort, 5 * 60_000);
  process.once('SIGTERM', abort);
  process.once('SIGINT', abort);
  try {
    const auth = await acquireWhatsAppPairingAuth(abort);
    let published = false;
    try {
      stdout.write('Scan the QR in WhatsApp → Linked devices.\n');
      let status = await pairSocket(auth, controller.signal);
      if (status === 'restart') {
        await auth.saveCreds();
        status = await pairSocket(auth, controller.signal);
      }
      controller.signal.throwIfAborted();
      if (status !== 'open' || !auth.state.creds.me?.id) throw new Error('Pairing did not complete');
      await auth.publish();
      published = true;
      stdout.write('WhatsApp paired. The collector can now connect.\n');
    } finally {
      if (!published) await auth.release();
    }
  } finally {
    clearTimeout(timeout);
    process.off('SIGTERM', abort);
    process.off('SIGINT', abort);
  }
}

if (import.meta.main) {
  try {
    await pairWhatsApp();
  } catch {
    stderr.write('WhatsApp pairing failed. Use an attached terminal and check session configuration and availability.\n');
    process.exitCode = 1;
  } finally {
    await closeMongoConnections();
  }
}
