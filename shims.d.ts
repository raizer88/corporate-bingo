// Dichiarazioni minime per i built-in di Node usati solo in vite.config.ts.
// Evitano di aggiungere @types/node, che non è fra le dipendenze ammesse.
declare module 'node:fs' {
  export function existsSync(path: string): boolean;
}

declare module 'node:path' {
  export function join(...parts: string[]): string;
}
