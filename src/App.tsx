import { useState, useEffect } from 'react';
import { Toaster } from 'react-hot-toast';
import AuthLanding from './components/AuthLanding';
import AdminLogin from './components/AdminLogin';
import AdminRegister from './components/AdminRegister';
import StudentLogin from './components/StudentLogin';
import StudentRegister from './components/StudentRegister';
import GeofenceTracker from './components/GeofenceTracker';
import BlinkFaceCapture from './components/BlinkFaceCapture';
import ODUploader from './components/ODUploader';
import FacultyDashboard from './components/FacultyDashboard';
import { useGeolocation, CAMPUS_CENTER } from './hooks/useGeolocation';
import {
  markAttendance,
  getStudent,
  getStudentByRollNo,
  updateStudent,
  uploadODRequest,
  saveToOfflineQueue,
  syncOfflineQueue,
  logout,
  auth,
  initializeAdminAccount
} from './utils/firebase';
import { format } from 'date-fns';
import toast from 'react-hot-toast';

interface User {
  uid: string;
  email: string | null;
  isAdmin: boolean;
}

type AuthScreen = 'landing' | 'admin-login' | 'admin-register' | 'student-login' | 'student-register';

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authScreen, setAuthScreen] = useState<AuthScreen>('landing');
  const [currentStep, setCurrentStep] = useState<'gps' | 'face' | 'status' | 'od' | 'complete'>('gps');
  const [studentData, setStudentData] = useState<any>(null);
  const [faceDescriptor, setFaceDescriptor] = useState<Float32Array | null>(null);
  const geoState = useGeolocation();

  useEffect(() => {
    // Initialize admin account on app load
    initializeAdminAccount().catch(console.error);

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

  const loadStudentData = async (retryCount = 0) => {
    if (!user) return;
    
    const rollNo = user.email?.split('@')[0] || 'Unknown';
    
    try {
      console.log('Loading student data for user:', user.uid, 'Attempt:', retryCount + 1);
      console.log('Network status:', navigator.onLine ? 'Online' : 'Offline');
      
      let student = await getStudent(user.uid);
      console.log('Student by UID result:', student);
      
      // If student not found by UID, try to extract rollNo from email and search by rollNo
      if (!student && user.email) {
        console.log('Student not found by UID, trying email approach');
        console.log('Extracted rollNo from email:', rollNo);
        
        if (rollNo && rollNo !== 'attendance.test') {
          console.log('Searching student by rollNo:', rollNo);
          student = await getStudentByRollNo(rollNo);
          console.log('Student by rollNo result:', student);
          
          // If found by rollNo but UID doesn't match, copy to UID record
          if (student && student.id !== user.uid) {
            console.log('Student found by rollNo, syncing to UID record...');
            await updateStudent(user.uid, {
              rollNo: student.rollNo,
              name: student.name,
              section: student.section,
              email: user.email || student.email,
              classId: student.classId
            });
            console.log('Profile synced to UID:', user.uid);
            student.id = user.uid;
          }
        }
      }
      
      if (student) {
        console.log('✅ Student data successfully loaded:', student);
        console.log('Student name:', student.name);
        console.log('Student rollNo:', student.rollNo);
        setStudentData(student);
        // Cache to localStorage
        localStorage.setItem(`student_${user.uid}`, JSON.stringify(student));
        
        // Convert stored descriptor back to Float32Array
        if (student.faceDescriptor) {
          const descriptor = student.faceDescriptor instanceof Float32Array 
            ? student.faceDescriptor 
            : new Float32Array(student.faceDescriptor as number[]);
          setFaceDescriptor(descriptor);
        }
      } else {
        console.warn('❌ No student data found for user:', user.uid);
        console.log('Setting fallback data with rollNo:', rollNo);
        
        // Set minimal fallback data
        setStudentData({
          rollNo: rollNo,
          name: rollNo,
          section: 'Not Specified',
          email: user.email
        });
      }
    } catch (error: any) {
      console.error('❌ Error loading student data:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      
      // Try to load from cache first
      try {
        console.log('Attempting to load from localStorage cache...');
        const cached = localStorage.getItem(`student_${user.uid}`);
        if (cached) {
          console.log('✅ Found cached student data');
          const cachedStudent = JSON.parse(cached);
          setStudentData(cachedStudent);
          toast('📚 Using cached profile (offline)', { icon: '📡' });
          return;
        }
      } catch (cacheError) {
        console.error('Could not load from cache:', cacheError);
      }
      
      // If offline and haven't retried enough, retry after a delay
      if (!navigator.onLine && retryCount < 5) {
        const delayMs = 1000 * (retryCount + 1); // Exponential backoff
        console.log(`Network offline. Retrying in ${delayMs}ms... (Attempt ${retryCount + 2}/6)`);
        setTimeout(() => {
          loadStudentData(retryCount + 1);
        }, delayMs);
        
        // Show fallback data immediately while retrying
        if (retryCount === 0) {
          console.log('Setting fallback data while retrying connection...');
          setStudentData({
            rollNo: rollNo,
            name: rollNo,
            section: 'Connecting...',
            email: user.email
          });
          toast('📡 Connecting... Please wait', { icon: '⏳', duration: 2000 });
        }
        return;
      }
      
      // If Firebase error and haven't retried, retry
      if ((error.code === 'FAILED_PRECONDITION' || error.message?.includes('offline')) && retryCount < 5) {
        const delayMs = 1000 * (retryCount + 1);
        console.log(`Firebase error. Retrying in ${delayMs}ms... (Attempt ${retryCount + 2}/6)`);
        setTimeout(() => {
          loadStudentData(retryCount + 1);
        }, delayMs);
        
        if (retryCount === 0) {
          setStudentData({
            rollNo: rollNo,
            name: rollNo,
            section: 'Connecting...',
            email: user.email
          });
          toast('🔄 Syncing profile... Please wait', { icon: '⏳', duration: 2000 });
        }
        return;
      }
      
      // After all retries, use fallback
      console.warn('Unable to load profile after retries. Using fallback.');
      toast.error('📡 Using your roll number. Connect to internet for full profile.');
      setStudentData({
        rollNo: rollNo,
        name: rollNo,
        section: 'Not Specified',
        email: user.email
      });
    }
  };

  const handleLoginSuccess = (loggedInUser: User) => {
    setUser(loggedInUser);
    // Don't reset authScreen - just set the user which will trigger the dashboard
    if (loggedInUser.isAdmin) {
      setCurrentStep('complete');
    } else {
      setCurrentStep('gps');
    }
  };

  const handleAuthRoleSelect = (role: 'admin' | 'student') => {
    if (role === 'admin') {
      setAuthScreen('admin-login');
    } else {
      setAuthScreen('student-login');
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      setUser(null);
      setAuthScreen('landing');
      setCurrentStep('gps');
      setStudentData(null);
      setFaceDescriptor(null);
      toast.success('Logged out successfully');
    } catch (error) {
      console.error('Logout error:', error);
    }
  };

  const handleFaceComplete = async (descriptor: Float32Array, isSkipped = false) => {
    console.log('handleFaceComplete called', { user: user?.uid, isSkipped });
    if (!user) {
      toast.error('User not authenticated');
      return;
    }

    try {
      // Only save/update face descriptor if it wasn't skipped
      if (!isSkipped) {
        // Save descriptor to student profile (for enrollment)
        // Always update to keep the latest face descriptor
        console.log('Updating student profile with face descriptor');
        await updateStudent(user.uid, {
          faceDescriptor: descriptor, // Will be converted to number[] in updateStudent
          enrolledFaces: (studentData?.enrolledFaces || 0) + 1
        });
        if (!studentData?.faceDescriptor) {
          toast.success('Face enrolled successfully');
        } else {
          toast.success('Face updated successfully');
        }
      }

      // Mark attendance directly and go to status page
      console.log('Setting face descriptor and marking attendance');
      setFaceDescriptor(descriptor);
      await markAttendanceRecord('present', descriptor);
      console.log('Attendance marked successfully');
    } catch (error) {
      console.error('Face processing error:', error);
      toast.error('Failed to process face: ' + (error instanceof Error ? error.message : String(error)));
    }
  };

  const handleODComplete = async (odData: {
    name: string;
    date: string;
    reason: string;
    isVerified: boolean;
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
    console.log('markAttendanceRecord called', { status, hasDescriptor: !!descriptor });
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

    const record: any = {
      studentId: user.uid,
      studentName: studentData?.name || user.email || 'Unknown',
      status,
      timestamp: firestoreTimestamp,
      gps: { lat, lng },
      classId: studentData?.classId || 'A1',
      faceMatchScore: descriptor ? 1.0 : undefined
    };

    // Only add odReason if it's provided
    if (odReason) {
      record.odReason = odReason;
    }

    try {
      console.log('Checking online status...');
      if (navigator.onLine) {
        console.log('Online - marking attendance in Firestore');
        await markAttendance(record);
        toast.success(`Attendance marked ✓ ${format(timestamp, 'h:mm a')}`);
        console.log('Setting currentStep to status');
        setCurrentStep('status');
      } else {
        console.log('Offline - saving to queue');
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
        console.log('Setting currentStep to status (offline)');
        setCurrentStep('status');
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
      setCurrentStep('status');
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
        {authScreen === 'landing' && <AuthLanding onSelectRole={handleAuthRoleSelect} />}
        {authScreen === 'admin-login' && (
          <AdminLogin
            onLoginSuccess={handleLoginSuccess}
            onSwitchToRegister={() => setAuthScreen('admin-register')}
            onBack={() => setAuthScreen('landing')}
          />
        )}
        {authScreen === 'admin-register' && (
          <AdminRegister
            onRegisterSuccess={handleLoginSuccess}
            onSwitchToLogin={() => setAuthScreen('admin-login')}
            onBack={() => setAuthScreen('landing')}
          />
        )}
        {authScreen === 'student-login' && (
          <StudentLogin
            onLoginSuccess={handleLoginSuccess}
            onSwitchToRegister={() => setAuthScreen('student-register')}
            onBack={() => setAuthScreen('landing')}
          />
        )}
        {authScreen === 'student-register' && (
          <StudentRegister
            onRegisterSuccess={handleLoginSuccess}
            onSwitchToLogin={() => setAuthScreen('student-login')}
            onBack={() => setAuthScreen('landing')}
          />
        )}
        <Toaster position="top-right" />
      </>
    );
  }

  // Progress indicator
  const getStepProgress = () => {
    const steps = ['gps', 'face', 'status', 'od', 'complete'];
    const currentIndex = steps.indexOf(currentStep);
    return { current: currentIndex + 1, total: steps.length };
  };

  const progress = getStepProgress();

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <nav className="bg-white/80 backdrop-blur-sm shadow-lg border-b border-white/20">
        <div className="max-w-4xl mx-auto px-6 py-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl flex items-center justify-center">
                <span className="text-white font-bold text-lg">📊</span>
              </div>
              <div>
                <h1 className="text-xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                  Smart Attendance Tracker
                </h1>
                <p className="text-xs text-gray-500">AI-Powered Student Management</p>
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <div className="text-right">
                <p className="text-sm font-medium text-gray-900">{studentData?.name || 'Student'}</p>
                <p className="text-xs text-gray-500">Roll No: {studentData?.rollNo || 'Loading...'}</p>
              </div>
              <button
                onClick={handleLogout}
                className="px-4 py-2 text-sm bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors font-medium"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </nav>

      <div className="max-w-4xl mx-auto px-6 py-8">
        {/* Progress Bar */}
        <div className="mb-8">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Attendance Process</h2>
            <span className="text-sm text-gray-500">Step {progress.current} of {progress.total}</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-gradient-to-r from-blue-500 to-purple-500 h-2 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${(progress.current / progress.total) * 100}%` }}
            ></div>
          </div>
          <div className="flex justify-between mt-2 text-xs text-gray-500">
            <span className={currentStep === 'gps' ? 'text-blue-600 font-medium' : ''}>📍 GPS</span>
            <span className={currentStep === 'face' ? 'text-blue-600 font-medium' : ''}>👤 Face</span>
            <span className={currentStep === 'status' ? 'text-blue-600 font-medium' : ''}>📊 Status</span>
            <span className={currentStep === 'od' ? 'text-blue-600 font-medium' : ''}>📄 OD Form</span>
            <span className={currentStep === 'complete' ? 'text-green-600 font-medium' : ''}>✅ Complete</span>
          </div>
        </div>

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
            <div className="bg-yellow-50 border-2 border-yellow-200 rounded-lg p-4">
              <p className="text-sm text-yellow-800 mb-3">
                <strong>Testing Mode:</strong> Face recognition with blink verification is required for production use.
                For testing purposes, you can bypass this requirement.
              </p>
              <button
                onClick={() => {
                  console.log('Skip button clicked');
                  toast('⚠️ Face verification bypassed - Testing mode only', { icon: '⚠️' });
                  try {
                    console.log('Calling handleFaceComplete with skip=true');
                    handleFaceComplete(new Float32Array(128), true); // Dummy descriptor for testing, isSkipped = true
                    console.log('Skip initiated successfully');
                  } catch (error) {
                    console.error('Skip error:', error);
                    toast.error('Error processing skip: ' + (error instanceof Error ? error.message : String(error)));
                  }
                }}
                className="w-full bg-yellow-600 text-white py-3 rounded-lg font-semibold hover:bg-yellow-700 transition-colors mb-2"
              >
                Skip Face Recognition (Testing Only) →
              </button>
            </div>
            <button
              onClick={() => setCurrentStep('face')}
              className="w-full bg-gray-600 text-white py-2 rounded-lg font-semibold hover:bg-gray-700 transition-colors"
            >
              ← Back to Face Verification
            </button>
          </div>
        )}

        {currentStep === 'status' && (
          <div className="bg-green-50 border-2 border-green-200 rounded-lg p-8 text-center">
            <div className="text-6xl mb-4">✓</div>
            <h2 className="text-3xl font-bold text-green-900 mb-6">
              Attendance Marked!
            </h2>
            
            <div className="bg-white rounded-lg p-6 mb-6 border-2 border-green-300 space-y-4">
              <div className="border-b pb-4">
                <p className="text-gray-600 font-semibold text-sm mb-2">Student Name</p>
                <p className="text-3xl font-bold text-blue-600">{studentData?.name || 'N/A'}</p>
              </div>
              
              <div className="border-b pb-4">
                <p className="text-gray-600 font-semibold text-sm mb-2">Roll Number</p>
                <p className="text-lg font-semibold text-gray-700">{studentData?.rollNo || 'N/A'}</p>
              </div>
              
              <div className="border-b pb-4">
                <p className="text-gray-600 font-semibold text-sm mb-2">Status</p>
                <p className="text-2xl font-bold text-green-600 bg-green-100 px-4 py-2 rounded-full inline-block">
                  ✓ Present
                </p>
              </div>
              
              <div>
                <p className="text-gray-600 font-semibold text-sm mb-2">Message</p>
                <p className="text-lg font-bold text-green-700">
                  ✅ Attendance Marked Successfully
                </p>
              </div>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => setCurrentStep('face')}
                className="flex-1 bg-gray-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-gray-700 transition-colors"
              >
                ← Back
              </button>
              
              <button
                onClick={() => setCurrentStep('od')}
                className="flex-1 bg-blue-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
              >
                Next →
              </button>
            </div>
          </div>
        )}

        {currentStep === 'od' && (
          <div className="space-y-4">
            <ODUploader
              studentId={user.uid}
              enrolledCRTSignatureUrl={studentData?.signatureUrl}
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
            <h2 className="text-3xl font-bold text-green-900 mb-4">
              Attendance Marked!
            </h2>
            
            <div className="bg-white rounded-lg p-6 mb-6 border-2 border-green-300 space-y-4">
              <div>
                <p className="text-gray-600 font-semibold text-sm">Roll Number</p>
                <p className="text-2xl font-bold text-blue-600">{studentData?.rollNo || 'N/A'}</p>
              </div>
              
              <div>
                <p className="text-gray-600 font-semibold text-sm">Status</p>
                <p className="text-2xl font-bold text-green-600 bg-green-100 px-4 py-2 rounded-full inline-block">
                  ✓ Present
                </p>
              </div>
              
              <div>
                <p className="text-gray-600 font-semibold text-sm">Message</p>
                <p className="text-lg font-bold text-green-700">
                  ✅ Your Attendance Has Been Marked Successfully
                </p>
              </div>
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setCurrentStep('gps');
                  toast.success('Ready for next attendance');
                }}
                className="flex-1 bg-blue-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
              >
                Mark Another Attendance
              </button>
              <button
                onClick={handleLogout}
                className="flex-1 bg-red-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-red-700 transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        )}
      </div>
      <Toaster position="top-right" />
    </div>
  );
}

export default App;
