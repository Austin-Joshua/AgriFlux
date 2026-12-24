import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { env } from './env';

let firebaseApp: App;

// Initialize Firebase Admin SDK using the centralized env config (modular v14 API)
if (!getApps().length) {
  if (
    env.FIREBASE_PROJECT_ID &&
    env.FIREBASE_CLIENT_EMAIL &&
    env.FIREBASE_PRIVATE_KEY &&
    env.FIREBASE_PRIVATE_KEY.includes('PRIVATE KEY')
  ) {
    try {
      firebaseApp = initializeApp({
        credential: cert({
          projectId: env.FIREBASE_PROJECT_ID,
          clientEmail: env.FIREBASE_CLIENT_EMAIL,
          privateKey: env.FIREBASE_PRIVATE_KEY,
        }),
      });
    } catch (err: any) {
      console.warn('⚠️ [FIREBASE] Credential init warning:', err.message);
      firebaseApp = initializeApp({
        projectId: env.FIREBASE_PROJECT_ID || 'agriflux-demo',
      });
    }
  } else {
    // Non-blocking fallback for cloud environments without Firebase secrets configured
    firebaseApp = initializeApp({
      projectId: env.FIREBASE_PROJECT_ID || 'agriflux-demo',
    });
  }
} else {
  firebaseApp = getApps()[0];
}

export const adminAuth = getAuth(firebaseApp);
export default firebaseApp;
