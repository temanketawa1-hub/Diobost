// Pintu masuk Vercel untuk semua /api/* (lihat server/src/index.ts). Batas waktu 60 dtk sesuai paket Hobby.
import { handleRemote } from '../server/src/index';

export const config = { maxDuration: 60 };

export default async function handler(req: any, res: any) {
  await handleRemote(req, res);
}
