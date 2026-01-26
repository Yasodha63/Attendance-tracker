import { useState } from 'react';
import { login, getStudentByRollNo, updateStudent } from '../utils/firebase';
import toast from 'react-hot-toast';

interface StudentLoginProps {
  onLoginSuccess: (user: { uid: string; email: string | null; isAdmin: boolean }) => void;
  onSwitchToRegister: () => void;
  onBack: () => void;
}

export default function StudentLogin({
  onLoginSuccess,
  onSwitchToRegister,
  onBack
}: StudentLoginProps) {
  const [rollNo, setRollNo] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    console.log('Login form submitted with:', { rollNo, password });

    if (!rollNo || !password) {
      toast.error('Please enter roll number and password');
      return;
    }

    setIsLoading(true);
    try {
      console.log('Attempting login for roll number:', rollNo);
      
      // First, try to login with Firebase
      const email = `${rollNo}@attendance.test`;
      console.log('Generated email:', email);
      
      const firebaseUser = await login(email, password);
      console.log('Firebase login successful, user:', firebaseUser.uid);

      // Proceed with login immediately after Firebase auth
      console.log('Firebase auth successful, proceeding with login...');
      
      // Try to check/create student profile in background (don't wait for it)
      getStudentByRollNo(rollNo)
        .then(student => {
          if (!student) {
            console.log('Creating student profile in background...');
            return updateStudent(firebaseUser.uid, {
              rollNo,
              name: rollNo,
              section: 'Not Specified',
              email,
              classId: 'A1'
            });
          }
        })
        .catch(err => {
          console.error('Background profile check/creation error (not blocking login):', err);
        });

      console.log('Calling onLoginSuccess immediately after Firebase auth');
      toast.success('Logged in successfully');
      
      // Call the callback with the user info - don't wait for Firestore
      onLoginSuccess({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        isAdmin: false
      });
    } catch (error: any) {
      console.error('Student login error:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      
      if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error('Invalid roll number or password');
      } else if (error.code === 'auth/too-many-requests') {
        toast.error('Too many login attempts. Please try again later.');
      } else {
        toast.error(error.message || 'Authentication failed');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
      <div className="bg-white rounded-xl shadow-xl p-8 w-full max-w-md">
        <button
          onClick={onBack}
          className="text-blue-600 hover:text-blue-700 mb-6 font-semibold"
        >
          ← Back to selection
        </button>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Student Login</h1>
          <p className="text-gray-600">Mark your attendance</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="rollNo" className="block text-sm font-medium text-gray-700 mb-2">
              Roll Number
            </label>
            <input
              id="rollNo"
              type="text"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="stu001"
              required
              autoFocus
              disabled={isLoading}
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="••••••••"
              required
              disabled={isLoading}
            />
          </div>

          <button
            type="submit"
            disabled={isLoading || !rollNo || !password}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-gray-600 mb-2">Don't have an account?</p>
          <button
            onClick={onSwitchToRegister}
            className="text-blue-600 hover:text-blue-700 font-semibold"
          >
            Register now
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-gray-200">
          <p className="text-xs text-gray-500 text-center mb-2">Test Student Account:</p>
          <div className="bg-blue-50 rounded-lg p-4 text-xs text-gray-600 space-y-1 mb-3">
            <p><strong>Roll Number:</strong> stu001</p>
            <p><strong>Password:</strong> 123</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setRollNo('stu001');
              setPassword('123');
              toast('Test credentials filled. Click Login button.');
            }}
            className="w-full bg-gray-200 text-gray-700 py-2 rounded-lg font-semibold hover:bg-gray-300 transition-colors text-sm"
          >
            🧪 Auto-fill Test Credentials
          </button>
        </div>
      </div>
    </div>
  );
}
