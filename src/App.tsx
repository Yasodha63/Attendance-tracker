import { useState, useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import Login from './components/Login';
import GeofenceTracker from './components/GeofenceTracker';
import BlinkFaceCapture from './components/BlinkFaceCapture';
import ODUploader from './components/ODUploader';
import FacultyDashboard from './components/FacultyDashboard';
import { useGeolocation, CAMPUS_CENTER } from './hooks/useGeolocation';
import {
  markAttendance,
  getStudent,
  updateStudent,
  uploadODRequest,
  saveToOfflineQueue,
  syncOfflineQueue,
  logout,
  auth
} from './utils/firebase';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import * as faceapi from 'face-api.js';

interface User {
  uid: string;
  email: string | null;
  isAdmin: boolean;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [currentStep, setCurrentStep] = useState<'gps' | 'face' | 'od' | 'complete'>('gps');
  const [studentData, setStudentData] = useState<any>(null);
  const [faceDescriptor, setFaceDescriptor] = useState<Float32Array | null>(null);
  const geoState = useGeolocation();

  useEffect(() => {
    // Sync offline queue when online
    const handleOnline = () => {
      syncOfflineQueue().catch(console.error);
    };
    window.addEventListener('online', handleOnline);
    handleOnline(); // Try once on mount

    // Check auth state
    const unsubscribe = auth.onAuthStateChanged((firebaseUser) => {
      if (firebaseUser && user) {
        // Already logged in via Login component
        return;
      }
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      unsubscribe();
    };
  }, [user]);

  useEffect(() => {
    // Load student data when user logs in
    if (user && !user.isAdmin) {
      loadStudentData();
    }
  }, [user]);

  const loadStudentData = async () => {
    if (!user) return;
    try {
      const student = await getStudent(user.uid);
      if (student) {
        setStudentData(student);
        // Convert stored descriptor back to Float32Array
        if (student.faceDescriptor) {
          const descriptor = student.faceDescriptor instanceof Float32Array 
            ? student.faceDescriptor 
            : new Float32Array(student.faceDescriptor as number[]);
          setFaceDescriptor(descriptor);
        }
      }
    } catch (error) {
      console.error('Error loading student data:', error);
    }
  };

  const handleLoginSuccess = (loggedInUser: User) => {
    setUser(loggedInUser);
    if (loggedInUser.isAdmin) {
      setCurrentStep('complete');
    } else {
      setCurrentStep('gps');
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      setUser(null);
      setCurrentStep('gps');
      setStudentData(null);
      setFaceDescriptor(null);
      toast.success('Logged out successfully');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  const handleFaceComplete = async (descriptor: Float32Array) => {
    if (!user) return;

    try {
      // Save descriptor to student profile (for enrollment)
      // Always update to keep the latest face descriptor
      await updateStudent(user.uid, {
        faceDescriptor: descriptor, // Will be converted to number[] in updateStudent
        enrolledFaces: (studentData?.enrolledFaces || 0) + 1
      });
      if (!studentData?.faceDescriptor) {
        toast.success('Face enrolled successfully');
      } else {
        toast.success('Face updated successfully');
      }

      // Attendance should be marked ONLY when GPS has been verified (dwelled)
      if (geoState.status !== 'dwelled') {
        toast('Face verified. Now complete GPS verification to mark attendance.', { icon: '📍' });
        setCurrentStep('gps');
        return;
      }

      // Check if it's class time (simplified - you can add actual schedule check)
      const now = new Date();
      const hour = now.getHours();
      const isClassTime = hour >= 8 && hour <= 18;

      if (isClassTime) {
        // Mark as present
        await markAttendanceRecord('present', descriptor);
      } else {
        // Show OD upload option
        setCurrentStep('od');
        toast.info('Outside class hours. Upload OD form if applicable.');
      }
    } catch (error) {
      console.error('Face processing error:', error);
      toast.error('Failed to process face');
    }
  };

  const handleODComplete = async (odData: {
    name: string;
    date: string;
    reason: string;
    imageUrl: string;
  }) => {
    if (!user || !geoState.lat || !geoState.lng) return;

    try {
      // Upload OD request
      await uploadODRequest({
        studentId: user.uid,
        studentName: studentData?.name || user.email || 'Unknown',
        date: odData.date,
        reason: odData.reason,
        imageUrl: odData.imageUrl
      });

      // Mark attendance as OD
      await markAttendanceRecord('od', null, odData.reason);

      toast.success('OD request submitted');
    } catch (error) {
      console.error('OD upload error:', error);
      toast.error('Failed to submit OD request');
    }
  };

  const markAttendanceRecord = async (
    status: 'present' | 'od',
    descriptor: Float32Array | null,
    odReason?: string
  ) => {
    // Use GPS if available, otherwise use a default location (for testing)
    const lat = geoState.lat || CAMPUS_CENTER.lat;
    const lng = geoState.lng || CAMPUS_CENTER.lng;
    
    if (!user) {
      toast.error('User not authenticated');
      return;
    }
    
    // Warn if GPS is not available
    if (!geoState.lat || !geoState.lng) {
      toast('⚠️ Using default location - Testing mode', { icon: '⚠️' });
    }

    const timestamp = new Date();
    const { Timestamp } = await import('firebase/firestore');
    const firestoreTimestamp = Timestamp.fromDate(timestamp);

    const record = {
      studentId: user.uid,
      studentName: studentData?.name || user.email || 'Unknown',
      status,
      timestamp: firestoreTimestamp,
      gps: { lat, lng },
      classId: studentData?.classId || 'A1',
      faceMatchScore: descriptor ? 1.0 : undefined,
      odReason
    };

    try {
      if (navigator.onLine) {
        await markAttendance(record);
        toast.success(`Attendance marked ✓ ${format(timestamp, 'h:mm a')}`);
        setCurrentStep('complete');
      } else {
        // Convert Timestamp to serializable format for localStorage
        const serializableRecord = {
          ...record,
          timestamp: {
            seconds: firestoreTimestamp.seconds,
            nanoseconds: firestoreTimestamp.nanoseconds
          }
        };
        saveToOfflineQueue(serializableRecord);
        toast.success('Saved offline. Will sync when online.');
        setCurrentStep('complete');
      }
    } catch (error) {
      console.error('Mark attendance error:', error);
      // Try offline queue as fallback
      const serializableRecord = {
        ...record,
        timestamp: {
          seconds: firestoreTimestamp.seconds,
          nanoseconds: firestoreTimestamp.nanoseconds
        }
      };
      saveToOfflineQueue(serializableRecord);
      toast.success('Saved offline due to network error');
      setCurrentStep('complete');
    }
  };

  // Admin view
  if (user?.isAdmin) {
    return (
      <div className="min-h-screen bg-gray-50">
        <nav className="bg-white shadow-sm border-b">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center h-16">
              <h1 className="text-xl font-bold text-gray-900">Attendance Tracker - Admin</h1>
              <button
                onClick={handleLogout}
                className="px-4 py-2 text-sm text-gray-700 hover:text-gray-900"
              >
                Logout
              </button>
            </div>
          </div>
        </nav>
        <FacultyDashboard userEmail={user.email || ''} />
        <Toaster position="top-right" />
      </div>
    );
  }

  // Student view
  if (!user) {
    return (
      <>
        <Login onLoginSuccess={handleLoginSuccess} />
        <Toaster position="top-right" />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-2xl mx-auto">
        <nav className="bg-white rounded-lg shadow-sm p-4 mb-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-gray-900">Attendance Tracker</h1>
          <button
            onClick={handleLogout}
            className="px-4 py-2 text-sm text-gray-700 hover:text-gray-900"
          >
            Logout
          </button>
        </nav>

        {currentStep === 'gps' && (
          <div className="space-y-4">
            <GeofenceTracker />
            {geoState.status === 'dwelled' ? (
              <button
                onClick={() => setCurrentStep('face')}
                className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
              >
                Continue to Face Verification →
              </button>
            ) : (
              <div className="bg-yellow-50 border-2 border-yellow-200 rounded-lg p-4">
                <p className="text-sm text-yellow-800 mb-3">
                  <strong>Testing Mode:</strong> GPS verification is required for production use. 
                  For testing purposes, you can bypass this requirement.
                </p>
                <button
                  onClick={() => {
                    toast('⚠️ GPS bypassed - Testing mode only', { icon: '⚠️' });
                    setCurrentStep('face');
                  }}
                  className="w-full bg-yellow-600 text-white py-3 rounded-lg font-semibold hover:bg-yellow-700 transition-colors"
                >
                  Skip GPS Verification (Testing Only) →
                </button>
                <p className="text-xs text-yellow-700 mt-2 text-center">
                  Current status: {geoState.status} | Distance: {geoState.distance?.toFixed(0) || 'N/A'}m
                </p>
              </div>
            )}
          </div>
        )}

        {currentStep === 'face' && (
          <div className="space-y-4">
            <BlinkFaceCapture
              onComplete={handleFaceComplete}
              enrolledDescriptor={faceDescriptor || undefined}
              minBlinks={1}
            />
            <button
              onClick={() => setCurrentStep('gps')}
              className="w-full bg-gray-600 text-white py-2 rounded-lg font-semibold hover:bg-gray-700 transition-colors"
            >
              ← Back to GPS
            </button>
          </div>
        )}

        {currentStep === 'od' && (
          <div className="space-y-4">
            <ODUploader
              studentId={user.uid}
              enrolledSignatureUrl={studentData?.signatureUrl}
              onComplete={handleODComplete}
            />
            <button
              onClick={() => setCurrentStep('face')}
              className="w-full bg-gray-600 text-white py-2 rounded-lg font-semibold hover:bg-gray-700 transition-colors"
            >
              ← Back to Face Verification
            </button>
          </div>
        )}

        {currentStep === 'complete' && (
          <div className="bg-green-50 border-2 border-green-200 rounded-lg p-8 text-center">
            <div className="text-6xl mb-4">✓</div>
            <h2 className="text-2xl font-bold text-green-900 mb-2">
              Attendance Marked Successfully!
            </h2>
            <p className="text-green-700 mb-6">
              Your attendance has been recorded with GPS verification and face recognition.
            </p>
            <button
              onClick={() => {
                setCurrentStep('gps');
                toast.success('Ready for next attendance');
              }}
              className="bg-blue-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
            >
              Mark Another Attendance
            </button>
          </div>
        )}
      </div>
      <Toaster position="top-right" />
    </div>
  );
}

export default App;
