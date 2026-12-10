# PlanejaAula IA — Firebase setup
1. Create a separate Firebase project on Spark. Do not enable billing.
2. Register a web app and copy its public web configuration into config.js. Never commit service-account credentials.
3. Enable Google sign-in in Authentication and authorize conectaesporte.github.io.
4. Create Cloud Firestore in production mode. Deploy firestore.rules from this directory to this project only.
5. Test unauthenticated access and cross-user denial in the emulator before enabling cloudEnabled.
6. Implement and validate account isolation, explicit local-data import, conflict handling and sign-out before enabling synchronization.
Current status: configuration scaffold only; no SDK initialization or cloud writes. Existing local storage is unchanged.
