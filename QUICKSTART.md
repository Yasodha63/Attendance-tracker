# Quick Start Guide for Attendance System

## Prerequisites
- Node.js 18+ installed
- npm installed
- Firebase account

## Step 1: Clone the Repository
```bash
git clone https://github.com/Sujithrababu/Attendance-System-geo-Facerecognition.git
cd Attendance-System-geo-Facerecognition
```

## Step 2: Install Dependencies
```bash
npm install
cd functions && npm install && cd ..
```

## Step 3: Download Face Recognition Models
```bash
mkdir -p public/models
cd public/models
curl -O https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/tiny_face_detector_model-weights_manifest.json
curl -O https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/tiny_face_detector_model-shard1
curl -O https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/face_landmark_68_model-weights_manifest.json
curl -O https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/face_landmark_68_model-shard1
curl -O https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/face_recognition_model-weights_manifest.json
curl -O https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/face_recognition_model-shard1
curl -O https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/face_recognition_model-shard2
cd ../..
```

## Step 4: Configure Firebase
1. Create a Firebase project at https://console.firebase.google.com
2. Enable Authentication, Firestore, Functions, and Hosting
3. Update `src/utils/firebase.ts` with your Firebase config
4. Update campus coordinates in `src/hooks/useGeolocation.ts`

## Step 5: Run the Application
```bash
npm run dev
```
Open http://localhost:5173 in your browser.

## Step 6: Build for Production
```bash
npm run build
firebase deploy --only hosting
```

For detailed instructions, see README.md.
