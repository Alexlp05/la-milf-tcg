import type { MetadataRoute } from 'next';

// Permet d'« ajouter à l'écran d'accueil » sur Android avec la bonne icône et sans barre de navigateur.
// Les PNG de public/icons/ sont générés à partir de src/app/icon.svg.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'La Milf TCG',
    short_name: 'La Milf TCG',
    description: 'Le jeu de cartes à collectionner de la bande.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8f6f2',
    theme_color: '#f8f6f2',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
