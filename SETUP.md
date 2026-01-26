# Quick Setup Guide

## Step 1: Install Dependencies

```bash
npm install
cd functions && npm install && cd ..
```

## Step 2: Download Face Models

### Option A: Use the script (Node.js)
```bash
node scripts/download-models.js
```

### Option B: Manual download
1. Create `public/models/` directory
2. Download these files from https://github.com/justadudewhohacks/face-api.js/tree/master/weights:
   - `tiny_face_detector_model-weights_manifest.json`
   - `tiny_face_detector_model-shard1`
   - `face_landmark_68_model-weights_manifest.json`
   - `face_landmark_68_model-shard1`
   - `face_recognition_model-weights_manifest.json`
   - `face_recognition_model-shard1`
   - `face_recognition_model-shard2`

## Step 3: Configure Firebase

1. Go to https://console.firebase.google.com
2. Create new project: `attendance-mvp-2026`
3. Enable:
   - Authentication (Email/Password)
   - Firestore Database
   - Functions
   - Hosting
4. Copy your config from Project Settings
5. Paste into `src/utils/firebase.ts` (replace the placeholder)

## Step 4: Update Campus Coordinates

Edit `src/hooks/useGeolocation.ts`:
```typescript
export const CAMPUS_CENTER = { lat: YOUR_LAT, lng: YOUR_LNG };
```

## Step 5: Initialize Firebase

```bash
firebase login
firebase init
# Select: Firestore, Functions, Hosting
```

## Step 6: Deploy

```bash
# Deploy rules
firebase deploy --only firestore:rules

# Build and deploy functions
cd functions && npm run build && cd ..
firebase deploy --only functions

# Build and deploy hosting
npm run build
firebase deploy --only hosting
```

## Step 7: Run Locally

```bash
npm run dev
```

Visit `http://localhost:5173`

## Create Test Accounts

1. Go to Firebase Console > Authentication
2. Add users manually OR use the register flow in the app:
   - `admin@test.com` / `admin123`
   - `stu001@test.com` / `123`

## Troubleshooting

- **Models 404**: Check `public/models/` exists and has all 7 files
- **GPS not working**: Use HTTPS or localhost, grant permissions
- **Camera denied**: Grant permissions, use HTTPS
- **Firebase errors**: Verify config in `src/utils/firebase.ts`
