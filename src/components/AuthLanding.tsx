// Auth landing page component

interface AuthLandingProps {
  onSelectRole: (role: 'admin' | 'student') => void;
}

export default function AuthLanding({ onSelectRole }: AuthLandingProps) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 px-4">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-2">Attendance Tracker</h1>
          <p className="text-lg text-gray-600">AI-Powered Student Attendance System</p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Admin Login */}
          <div
            onClick={() => onSelectRole('admin')}
            className="bg-white rounded-xl shadow-xl p-8 cursor-pointer hover:shadow-2xl hover:scale-105 transition-all duration-300"
          >
            <div className="flex justify-center mb-4">
              <div className="text-5xl">🔐</div>
            </div>
            <h2 className="text-2xl font-bold text-center text-gray-900 mb-2">Admin Login</h2>
            <p className="text-center text-gray-600 mb-6">
              Access the faculty dashboard to manage attendance records
            </p>
            <div className="bg-red-50 rounded-lg p-4 mb-4">
              <p className="text-sm text-gray-700">
                <strong>Default Credentials:</strong>
              </p>
              <p className="text-sm text-gray-600 mt-1">
                Roll Number: <code className="bg-white px-2 py-1 rounded">admin</code>
              </p>
              <p className="text-sm text-gray-600">
                Password: <code className="bg-white px-2 py-1 rounded">admin123</code>
              </p>
            </div>
            <button className="w-full bg-red-600 text-white py-3 rounded-lg font-semibold hover:bg-red-700 transition-colors">
              🔑 Admin Login
            </button>
          </div>

          {/* Student Portal */}
          <div
            onClick={() => onSelectRole('student')}
            className="bg-white rounded-xl shadow-xl p-8 cursor-pointer hover:shadow-2xl hover:scale-105 transition-all duration-300"
          >
            <div className="flex justify-center mb-4">
              <div className="text-5xl">👥</div>
            </div>
            <h2 className="text-2xl font-bold text-center text-gray-900 mb-2">Student Portal</h2>
            <p className="text-center text-gray-600 mb-6">
              Register your account or login to mark your attendance
            </p>
            <div className="bg-blue-50 rounded-lg p-4 mb-4">
              <p className="text-sm text-gray-700">
                <strong>Test Account:</strong>
              </p>
              <p className="text-sm text-gray-600 mt-1">
                Roll Number: <code className="bg-white px-2 py-1 rounded">stu001</code>
              </p>
              <p className="text-sm text-gray-600">
                Password: <code className="bg-white px-2 py-1 rounded">123</code>
              </p>
            </div>
            <button className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors">
              📚 Student Portal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
