# Deployment Guide

## Prerequisites
- Node.js 18+ installed
- Firebase CLI installed (`npm install -g firebase-tools`)
- Firebase account and project created

## Step-by-Step Deployment

### 1. Install Dependencies
```bash
npm install
cd functions && npm install && cd ..
```

### 2. Download Face Models
```bash
node scripts/download-models.js
```

Or manually download from: https://github.com/justadudewhohacks/face-api.js/tree/master/weights

### 3. Configure Firebase

#### Create Firebase Project
1. Go to https://console.firebase.google.com
2. Click "Add project"
3. Project name: `attendance-mvp-2026` (or your choice)
4. Enable Google Analytics (optional)

#### Enable Services
1. **Authentication**
   - Go to Authentication > Sign-in method
   - Enable "Email/Password"

2. **Firestore Database**
   - Go to Firestore Database
   - Click "Create database"
   - Start in test mode (rules will be updated)
   - Choose location closest to your users

3. **Functions**
   - Go to Functions
   - Follow setup instructions (may require billing)

4. **Hosting**
   - Go to Hosting
   - Click "Get started"

#### Get Firebase Config
1. Go to Project Settings (gear icon)
2. Scroll to "Your apps"
3. Click web icon (`</>`)
4. Register app: "Attendance Tracker"
5. Copy the `firebaseConfig` object

#### Update Config in Code
Edit `src/utils/firebase.ts`:
```typescript
const firebaseConfig = {
  apiKey: "AIza...",           // Your API key
  authDomain: "attendance-mvp-2026.firebaseapp.com",
  projectId: "attendance-mvp-2026",
  storageBucket: "attendance-mvp-2026.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc..."
};
```

### 4. Update Campus Coordinates
Edit `src/hooks/useGeolocation.ts`:
```typescript
export const CAMPUS_CENTER = { lat: YOUR_LATITUDE, lng: YOUR_LONGITUDE };
```

### 5. Initialize Firebase CLI
```bash
firebase login
firebase init
```

Select:
- ✅ Firestore: Configure security rules and indexes files
- ✅ Functions: Configure a Cloud Functions directory
- ✅ Hosting: Configure files for Firebase Hosting

When prompted:
- Use existing `firestore.rules`? **Yes**
- Use existing `firestore.indexes.json`? **Yes**
- Functions language: **TypeScript**
- ESLint: **Yes**
- Install dependencies: **Yes**
- Public directory: **dist**
- Single-page app: **Yes**
- Set up automatic builds: **No** (for now)

### 6. Deploy Firestore Rules
```bash
firebase deploy --only firestore:rules
```

### 7. Build and Deploy Functions
```bash
cd functions
npm run build
cd ..
firebase deploy --only functions
```

### 8. Build Frontend
```bash
npm run build
```

### 9. Deploy to Hosting
```bash
firebase deploy --only hosting
```

### 10. Create Test Users

#### Via Firebase Console:
1. Go to Authentication > Users
2. Click "Add user"
3. Create:
   - Email: `admin@test.com`, Password: `admin123`
   - Email: `stu001@test.com`, Password: `123`

#### Via App:
1. Visit your deployed site
2. Click "Register"
3. Create accounts manually

## Post-Deployment

### Verify Deployment
1. Visit your hosting URL (shown after deployment)
2. Test login with test accounts
3. Check browser console for errors
4. Test GPS (must use HTTPS or localhost)
5. Test camera access (must use HTTPS)

### Common Issues

**Models 404 Error:**
- Verify `public/models/` has all 7 files
- Check file names match exactly
- Clear browser cache

**GPS Not Working:**
- Must use HTTPS (or localhost for dev)
- Grant location permissions
- Check coordinates are correct

**Camera Denied:**
- Grant camera permissions
- Must use HTTPS
- Check browser security settings

**Firebase Errors:**
- Verify config in `src/utils/firebase.ts`
- Check Firestore rules are deployed
- Verify Functions are deployed

### Enable Automatic Deploys (Optional)

#### GitHub Actions:
Create `.github/workflows/deploy.yml`:
```yaml
name: Deploy
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm install
      - run: npm run build
      - uses: FirebaseExtended/action-hosting-deploy@v0
        with:
          repoToken: '${{ secrets.GITHUB_TOKEN }}'
          firebaseServiceAccount: '${{ secrets.FIREBASE_SERVICE_ACCOUNT }}'
          channelId: live
          projectId: attendance-mvp-2026
```

## Monitoring

### View Logs
```bash
firebase functions:log
```

### Check Firestore Data
1. Go to Firebase Console > Firestore
2. View collections: `attendance`, `students`, `od_requests`

### Performance Monitoring
- Enable Firebase Performance Monitoring
- Check browser DevTools > Network tab
- Monitor function execution times

## Rollback (If Needed)
```bash
# Rollback hosting
firebase hosting:channel:deploy --expires 1d

# Or use Firebase Console > Hosting > Releases
```

## Security Checklist
- [ ] Firestore rules deployed
- [ ] Authentication enabled
- [ ] HTTPS enabled (automatic with Firebase Hosting)
- [ ] CORS configured (if using external domains)
- [ ] Environment variables secured (if any)

## Support
For issues, check:
- Firebase Console > Functions > Logs
- Browser DevTools Console
- Network tab for API errors
