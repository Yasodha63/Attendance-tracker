import { useState } from 'react';
import { login } from '../utils/firebase';
import toast from 'react-hot-toast';

interface AdminLoginProps {
  onLoginSuccess: (user: { uid: string; email: string | null; isAdmin: boolean }) => void;
  onSwitchToRegister?: () => void;
  onBack: () => void;
}

export default function AdminLogin({ onLoginSuccess, onSwitchToRegister, onBack }: AdminLoginProps) {
  const [rollNo, setRollNo] = useState('admin');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    console.log('Admin login form submitted');

    if (!rollNo || !password) {
      toast.error('Please enter admin ID and password');
      return;
    }

    setIsLoading(true);
    try {
      console.log('Attempting admin login');
      const email = `${rollNo}@attendance.admin`;
      const firebaseUser = await login(email, password);
      console.log('Admin login successful:', firebaseUser.uid);
      
      toast.success('Logged in successfully');
      onLoginSuccess({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        isAdmin: true
      });
    } catch (error: any) {
      console.error('Admin login error:', error);
      console.error('Error code:', error.code);
      if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error('Invalid admin credentials');
      } else {
        toast.error(error.message || 'Authentication failed');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-red-50 to-red-100 px-4">
      <div className="bg-white rounded-xl shadow-xl p-8 w-full max-w-md">
        <button
          onClick={onBack}
          className="text-red-600 hover:text-red-700 mb-6 font-semibold"
        >
          ← Back to selection
        </button>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Admin Portal</h1>
          <p className="text-gray-600">Faculty Dashboard Access</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label htmlFor="rollNo" className="block text-sm font-medium text-gray-700 mb-2">
              Admin ID
            </label>
            <input
              id="rollNo"
              type="text"
              value={rollNo}
              onChange={(e) => setRollNo(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
              placeholder="admin"
              required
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
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
              placeholder="••••••••"
              required
              autoFocus
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-red-600 text-white py-3 rounded-lg font-semibold hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-gray-200">
          <p className="text-xs text-gray-500 text-center mb-3">Default Admin Credentials:</p>
          <div className="bg-red-50 rounded-lg p-4 text-xs text-gray-600 space-y-1 mb-4">
            <p><strong>Admin ID:</strong> admin</p>
            <p><strong>Password:</strong> admin123</p>
          </div>
          
          {onSwitchToRegister && (
            <>
              <p className="text-gray-600 text-center mb-3">Don't have an account?</p>
              <button
                type="button"
                onClick={onSwitchToRegister}
                className="w-full text-red-600 hover:text-red-700 font-semibold"
              >
                Create Admin Account
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
