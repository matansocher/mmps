import { DisconnectReason, makeWASocket } from 'baileys';
import { stderr, stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import qrcode from 'qrcode-terminal';
import { closeMongoConnections } from '@core/mongo';
import { acquireWhatsAppPairingAuth, WHATSAPP_SOCKET_OPTIONS } from './auth';
import type { WhatsAppAuth } from './auth';

async function pairSocket(auth: WhatsAppAuth, signal: AbortSignal, phone?: string): Promise<'open' | 'restart'> {
  signal.throwIfAborted();
  const socket = makeWASocket({ ...WHATSAPP_SOCKET_OPTIONS, auth: auth.state });
  let opened = false;
  let failed = false;
  let codeRequested = false;
  let onSocketCloseError: (err: unknown) => void = () => {};
  const stop = () => {
    void socket.end(undefined).catch((err) => onSocketCloseError(err));
  };
  try {
    return await new Promise<'open' | 'restart'>((resolve, reject) => {
      onSocketCloseError = reject;
      signal.addEventListener('abort', stop, { once: true });
      socket.ev.on('creds.update', () => {
        void auth.saveCreds().catch(() => {
          failed = true;
          stop();
        });
      });
      socket.ev.on('connection.update', async ({ qr, connection, lastDisconnect }) => {
        if (qr && !signal.aborted) {
          if (!phone) qrcode.generate(qr, { small: true }, (image: string) => stdout.write(`${image}\n`));
          else if (!codeRequested) {
            codeRequested = true;
            try {
              const code = await socket.requestPairingCode(phone);
              if (!signal.aborted) stdout.write(`Link with phone number instead: ${code.slice(0, 4)}-${code.slice(4)}\n`);
            } catch {
              reject(new Error('Could not obtain a phone pairing code'));
            }
          }
        }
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

async function askPhone(signal: AbortSignal): Promise<string> {
  const terminal = createInterface({ input: stdin, output: stdout });
  try {
    const phone = (await terminal.question('Your WhatsApp number with country code: ', { signal })).trim().replace(/^\+/, '');
    if (!/^[1-9]\d{6,14}$/.test(phone)) throw new Error('Use international digits without spaces');
    return phone;
  } finally {
    terminal.close();
  }
}

export async function pairWhatsApp(readPhone?: (signal: AbortSignal) => Promise<string>): Promise<void> {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error('Pairing requires an interactive terminal');
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = setTimeout(abort, 5 * 60_000);
  process.once('SIGTERM', abort);
  process.once('SIGINT', abort);
  try {
    const phone = await readPhone?.(controller.signal);
    const auth = await acquireWhatsAppPairingAuth(abort);
    let published = false;
    try {
      stdout.write(phone ? 'On your phone: Linked devices > Link a device > Link with phone number instead.\n' : 'Scan the QR in WhatsApp → Linked devices.\n');
      let status = await pairSocket(auth, controller.signal, phone);
      if (status === 'restart') {
        await auth.saveCreds();
        status = await pairSocket(auth, controller.signal, phone);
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
    await pairWhatsApp(process.argv.includes('--phone') ? askPhone : undefined);
  } catch {
    stderr.write('WhatsApp pairing failed. Use an attached terminal and check session configuration and availability.\n');
    process.exitCode = 1;
  } finally {
    await closeMongoConnections();
  }
}
