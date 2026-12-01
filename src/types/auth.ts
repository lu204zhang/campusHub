type Role = 'student' | 'staff';

interface AuthContext {
  userId: string;
  tenantId: string;
  role: Role;
}

export { type AuthContext, type Role };
