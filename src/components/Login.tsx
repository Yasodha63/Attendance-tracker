import { useState } from 'react';
import { login, register, updateStudent, getStudentByRollNo } from '../utils/firebase';
import toast from 'react-hot-toast';

interface LoginProps {
  onLoginSuccess: (user: { uid: string; email: string | null; isAdmin: boolean }) => void;
}

export default function Login({ onLoginSuccess }: LoginProps) {
  const [rollNo, setRollNo] = useState('');
  const [name, setName] = useState('');
  const [section, setSection] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRegistering) {
      if (!rollNo || !name || !section || !password) {
        toast.error('Please fill all fields');
        return;
      }
    } else {
      if (!rollNo || !password) {
        toast.error('Please enter roll number and password');
        return;
      }
    }

    setIsLoading(true);
    try {
      let firebaseUser;
      const isAdmin = rollNo === 'admin';
      
      if (isRegistering) {
        // Create email from rollNo for Firebase auth
        const email = `${rollNo}@attendance.test`;
        firebaseUser = await register(email, password);

        // Save student data
        await updateStudent(firebaseUser.uid, {
          rollNo,
          name,
          section,
          email,
          classId: 'A1' // Default class
        });

        toast.success('Account created successfully');
      } else {
        // Login using rollNo
        const email = `${rollNo}@attendance.test`;
        try {
          firebaseUser = await login(email, password);
        } catch (error: any) {
          // Check if this is an auth error
          if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
            toast.error('Invalid roll number or password');
            setIsLoading(false);
            return;
          }
          throw error;
        }

        // If not admin, verify student exists in database
        if (!isAdmin) {
          const student = await getStudentByRollNo(rollNo);
          if (!student) {
            toast.error('Student profile not found. Please contact administrator');
            setIsLoading(false);
            return;
          }
        }
        
        toast.success('Logged in successfully');
      }

      onLoginSuccess({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        isAdmin
      });
    } catch (error: any) {
      console.error('Login error:', error);
      toast.error(error.message || 'Authentication failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
      <div className="bg-white rounded-xl shadow-xl p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Attendance Tracker</h1>
          <p className="text-gray-600">AI-Powered Student Attendance System</p>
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
            />
          </div>

          {isRegistering && (
            <>
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-2">
                  Name
                </label>
                <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="John Doe"
                  required
                />
              </div>

              <div>
                <label htmlFor="section" className="block text-sm font-medium text-gray-700 mb-2">
                  Section
                </label>
                <input
                  id="section"
                  type="text"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="A"
                  required
                />
              </div>
            </>
          )}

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
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading
              ? 'Processing...'
              : isRegistering
              ? 'Create Account'
              : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <button
            onClick={() => setIsRegistering(!isRegistering)}
            className="text-sm text-blue-600 hover:text-blue-700"
          >
            {isRegistering
              ? 'Already have an account? Sign in'
              : "Don't have an account? Register"}
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-gray-200">
          <p className="text-xs text-gray-500 text-center mb-2">Test Accounts:</p>
          <div className="text-xs text-gray-600 space-y-1">
            <p><strong>Admin:</strong> admin / admin123</p>
            <p><strong>Student:</strong> stu001 / 123</p>
          </div>
        </div>
      </div>
    </div>
  );
}
