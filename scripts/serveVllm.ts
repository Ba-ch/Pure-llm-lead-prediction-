import { createVllmProxy } from './vllmProxy';

const target = process.argv[2] ?? 'http://127.0.0.1:18001';
const url = new URL(target);
if (url.protocol === 'http:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
  console.warn('Connexion HTTP non chiffrée vers la VM. Utilisez uniquement des données fictives. Pour les conversations réelles, utilisez SSH ou HTTPS.');
}

createVllmProxy(target).listen(18000, '127.0.0.1', () => {
  console.log('Dans Settings, choisissez OpenAI et saisissez http://127.0.0.1:18000/v1 comme Base URL. Laissez la clé vide.');
  console.log('Gardez cette fenêtre ouverte. Ctrl+C arrête le relais.');
});
