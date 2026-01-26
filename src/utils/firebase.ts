import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, User } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, getDoc, getDocs, query, where, Timestamp, addDoc, onSnapshot, enableIndexedDbPersistence } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getFunctions } from 'firebase/functions';

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyA2_wCfEwn_Xh-kaK81uWU-l9B9cbHu-II",
  authDomain: "attendancesystem-922cd.firebaseapp.com",
  projectId: "attendancesystem-922cd",
  storageBucket: "attendancesystem-922cd.firebasestorage.app",
  messagingSenderId: "559036120072",
  appId: "1:559036120072:web:d36dead2ce78bd77b4e5bd",
  measurementId: "G-J6C6CN4W8X"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app);

// Enable offline persistence
enableIndexedDbPersistence(db).catch((err) => {
  if (err.code === 'failed-precondition') {
    console.log('Multiple tabs open, persistence can only be enabled in one tab at a time.');
  } else if (err.code === 'unimplemented') {
    console.log('The current browser does not support persistence.');
  } else {
    console.log('Offline persistence enabled');
  }
});

// Auth helpers
export async function login(email: string, password: string): Promise<User> {
  const userCredential = await signInWithEmailAndPassword(auth, email, password);
  return userCredential.user;
}

export async function register(email: string, password: string): Promise<User> {
  const userCredential = await createUserWithEmailAndPassword(auth, email, password);
  return userCredential.user;
}

export async function logout(): Promise<void> {
  await signOut(auth);
}

// Initialize admin account if it doesn't exist
export async function initializeAdminAccount(): Promise<void> {
  try {
    const adminEmail = 'admin@attendance.test';
    const adminPassword = 'admin123';
    
    try {
      // Try to login with admin credentials
      await login(adminEmail, adminPassword);
    } catch (error: any) {
      // If admin doesn't exist, create the account
      if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
        try {
          const adminUser = await register(adminEmail, adminPassword);
          // Save admin profile
          await updateStudent(adminUser.uid, {
            rollNo: 'admin',
            name: 'Administrator',
            section: 'Admin',
            email: adminEmail,
            classId: 'ADMIN'
          });
          console.log('Admin account created successfully');
        } catch (registerError: any) {
          // Admin account might already exist but with different credentials
          if (registerError.code !== 'auth/email-already-in-use') {
            console.error('Failed to create admin account:', registerError);
          }
        }
      }
    }
  } catch (error) {
    console.error('Error initializing admin account:', error);
  }
}

// Firestore helpers
export interface AttendanceRecord {
  studentId: string;
  studentName: string;
  status: 'present' | 'absent' | 'od';
  timestamp: Timestamp;
  gps: { lat: number; lng: number };
  classId: string;
  faceMatchScore?: number;
  odReason?: string;
  hash: string;
}

export interface Student {
  id: string;
  rollNo: string;
  name: string;
  section: string;
  email: string;
  classId: string;
  faceDescriptor?: number[] | Float32Array; // Store as number[] in Firestore, convert to Float32Array when loading
  enrolledFaces?: number;
  signatureUrl?: string;
}

export interface ODRequest {
  id: string;
  studentId: string;
  studentName: string;
  date: string;
  reason: string;
  imageUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  timestamp: Timestamp;
}

export async function markAttendance(record: Omit<AttendanceRecord, 'hash'>): Promise<string> {
  // Convert timestamp to Timestamp if it's in serialized format
  let timestamp = record.timestamp;
  if (timestamp && typeof timestamp === 'object' && 'seconds' in timestamp && !('toMillis' in timestamp)) {
    const { Timestamp } = await import('firebase/firestore');
    timestamp = Timestamp.fromMillis((timestamp as any).seconds * 1000);
  }
  
  // Generate hash for tamper-proofing
  const timestampMillis = (timestamp as any).toMillis?.() || Date.now();
  const hashData = `${record.studentId}-${timestampMillis}-${record.gps.lat}-${record.gps.lng}`;
  const hash = await sha256(hashData);
  
  const docRef = await addDoc(collection(db, 'attendance'), {
    ...record,
    timestamp,
    hash
  });
  
  return docRef.id;
}

export async function getStudent(studentId: string): Promise<Student | null> {
  const docRef = doc(db, 'students', studentId);
  const docSnap = await getDoc(docRef);

  if (docSnap.exists()) {
    const data = docSnap.data();
    // Convert number[] back to Float32Array if present
    if (data.faceDescriptor && Array.isArray(data.faceDescriptor)) {
      data.faceDescriptor = new Float32Array(data.faceDescriptor);
    }
    return { id: docSnap.id, ...data } as Student;
  }

  return null;
}

export async function getStudentByRollNo(rollNo: string): Promise<Student | null> {
  const q = query(collection(db, 'students'), where('rollNo', '==', rollNo));
  const querySnapshot = await getDocs(q);

  if (!querySnapshot.empty) {
    const doc = querySnapshot.docs[0];
    const data = doc.data();
    // Convert number[] back to Float32Array if present
    if (data.faceDescriptor && Array.isArray(data.faceDescriptor)) {
      data.faceDescriptor = new Float32Array(data.faceDescriptor);
    }
    return { id: doc.id, ...data } as Student;
  }

  return null;
}

export async function updateStudent(studentId: string, data: Partial<Student>): Promise<void> {
  const docRef = doc(db, 'students', studentId);
  // Convert Float32Array to number[] for Firestore storage
  const firestoreData: any = { ...data };
  if (firestoreData.faceDescriptor instanceof Float32Array) {
    firestoreData.faceDescriptor = Array.from(firestoreData.faceDescriptor);
  }
  await setDoc(docRef, firestoreData, { merge: true });
}

export async function getAttendanceByClass(classId: string, date: Date): Promise<AttendanceRecord[]> {
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);

  const q = query(
    collection(db, 'attendance'),
    where('classId', '==', classId),
    where('timestamp', '>=', Timestamp.fromDate(startOfDay)),
    where('timestamp', '<=', Timestamp.fromDate(endOfDay))
  );

  const querySnapshot = await getDocs(q);
  return querySnapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  } as AttendanceRecord & { id: string }));
}

export function subscribeToAttendance(
  classId: string,
  date: Date,
  callback: (records: (AttendanceRecord & { id: string })[]) => void
): () => void {
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);

  const q = query(
    collection(db, 'attendance'),
    where('classId', '==', classId),
    where('timestamp', '>=', Timestamp.fromDate(startOfDay)),
    where('timestamp', '<=', Timestamp.fromDate(endOfDay))
  );

  return onSnapshot(q, (snapshot) => {
    const records = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    } as AttendanceRecord & { id: string }));
    callback(records);
  });
}

export async function uploadODRequest(od: Omit<ODRequest, 'id' | 'timestamp' | 'status'>): Promise<string> {
  const docRef = await addDoc(collection(db, 'od_requests'), {
    ...od,
    status: 'pending' as const,
    timestamp: Timestamp.now()
  });
  return docRef.id;
}

// Hash function
async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Offline queue
const OFFLINE_QUEUE_KEY = 'attendance_offline_queue';

export function saveToOfflineQueue(record: Omit<AttendanceRecord, 'hash'>): void {
  const queue = getOfflineQueue();
  queue.push(record);
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
}

export function getOfflineQueue(): Omit<AttendanceRecord, 'hash'>[] {
  const stored = localStorage.getItem(OFFLINE_QUEUE_KEY);
  return stored ? JSON.parse(stored) : [];
}

export function clearOfflineQueue(): void {
  localStorage.removeItem(OFFLINE_QUEUE_KEY);
}

export async function syncOfflineQueue(): Promise<void> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return;

  const syncedIndices: number[] = [];

  for (let i = 0; i < queue.length; i++) {
    const record = queue[i];
    try {
      // Convert timestamp back to Firestore Timestamp if needed
      let timestamp = record.timestamp;
      if (timestamp && typeof timestamp === 'object' && 'seconds' in timestamp) {
        const { Timestamp } = await import('firebase/firestore');
        timestamp = Timestamp.fromMillis((timestamp as any).seconds * 1000);
      }
      
      const recordWithTimestamp = {
        ...record,
        timestamp
      };
      
      await markAttendance(recordWithTimestamp);
      syncedIndices.push(i);
    } catch (error) {
      console.error('Failed to sync record:', error);
      // Continue with other records
    }
  }

  // Remove synced records from queue
  if (syncedIndices.length > 0) {
    const remainingQueue = queue.filter((_, index) => !syncedIndices.includes(index));
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remainingQueue));
  }
}
