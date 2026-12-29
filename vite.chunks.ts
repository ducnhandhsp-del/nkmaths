// Match only modules already in this entry's graph. Portal must never pull in Admin vendors.
export function manualChunks(id: string) {
  if (!id.includes('/node_modules/')) return;
  if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-vendor';
  if (id.includes('/node_modules/lucide-react/')) return 'lucide-react';
  if (id.includes('/node_modules/recharts/')) return 'recharts';

  // Firestore's transport and regex engine are only needed with the database SDK.
  if (/\/node_modules\/(@firebase\/webchannel-wrapper|re2js)\//.test(id)) return 'firebase-transport';
  const sdk = id.match(/\/node_modules\/@?firebase\/([^/]+)\//)?.[1];
  if (sdk && ['auth', 'app-check', 'firestore', 'functions'].includes(sdk)) return `firebase-${sdk}`;
  if (sdk) return 'firebase';
}
