import { firebaseConfig, firebaseSdkVersion, cloudConfigured } from './config.js';

// Authentication is independent of synchronization. No Firestore or access to locally saved materials.
let pending;
let busy = false;
export async function prepareAuth({ enabled = false } = {}) {
  if (!enabled) throw new Error('Autenticação experimental desativada.');
  if (!pending) {
    pending = (async () => {
      const base = 'https://www.gstatic.com/firebasejs/' + firebaseSdkVersion + '/';
      const [appSdk, authSdk] = await Promise.all([
        import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')
      ]);
      const name = 'planejaaula-beta-auth';
      const app = appSdk.getApps().find(a => a.name === name) || appSdk.initializeApp(firebaseConfig, name);
      const auth = authSdk.getAuth(app);
      await authSdk.setPersistence(auth, authSdk.browserLocalPersistence);
      await auth.authStateReady();
      return Object.freeze({
        subscribe(listener, onError) {
          return authSdk.onAuthStateChanged(auth, user => listener(user ? {
            uid: user.uid, displayName: user.displayName, email: user.email
          } : null), onError);
        },
        async generationToken() {
          const current=auth.currentUser;
          if(!current || !current.emailVerified) return null;
          const token=await current.getIdToken();
          return auth.currentUser===current ? token : null;
        },
        async signIn() {
          if (busy) throw new Error('Aguarde a operação atual.');
          busy = true;
          try {
            const provider = new authSdk.GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            await authSdk.signInWithPopup(auth, provider);
          } finally { busy = false; }
        },
        async signOut() {
          if (busy) throw new Error('Aguarde a operação atual.');
          busy = true;
          try { await authSdk.signOut(auth); } finally { busy = false; }
        },
        synchronizationEnabled() { return cloudConfigured(); }
      });
    })().catch(error => { pending = undefined; throw error; });
  }
  return pending;
}
