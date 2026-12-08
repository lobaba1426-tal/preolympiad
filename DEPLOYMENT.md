# Hasanah Hadith Olympiad 2027 — Firebase Setup & Deployment Guide

## 1. Firebase Configuration
- Client SDK configuration is loaded from `firebase-applet-config.json` (and optionally overridden via `VITE_FIREBASE_*` environment variables in `.env`).
- Firestore Database ID (`ai-studio-cc555a2d-0273-4f15-9793-e7bceb6abc2e`) is passed explicitly to `getFirestore(app, databaseId)`.

## 2. Authentication Providers
- **Google Sign-In**: Enabled by default.
- **Email/Password Registration & Reset**: If you want students to register with email and password directly, open **Firebase Console → Authentication → Sign-in method** and enable **Email/Password**.

## 3. Admin Access Control
- Admin privileges are enforced in `firestore.rules` via `/admins/{uid}` and the bootstrapped admin email (`lobaba1426@gmail.com`) with `email_verified == true`.
- To promote another user to admin, add their UID document to `/admins/{uid}` from the Firebase Console or an existing admin session.
- **Note**: Please review and customize `firestore.rules` before sharing your application broadly.

## 4. Deploying Firestore Rules & Hosting
```bash
npm install
npm run build
firebase deploy --only firestore:rules,hosting
```
