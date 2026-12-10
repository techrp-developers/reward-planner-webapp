// The signed-in employee's id, for keeping per-employee data apart (sticky notes, saved for
// later, local game scores).
//
// The id comes only from the profile the backend returned for this session (/user-info). The
// temporary profile set right after sign-in has no id, so until the backend confirms the profile
// the id is null and callers must not read or write per-employee data. There is no fallback id.
import { useAuth } from './AuthContext';
import { verifiedEmployeeId } from '../utils/employeeKeys';

export { employeeStorageKey, verifiedEmployeeId } from '../utils/employeeKeys';

/** The signed-in employee's verified id, or null while signed out or before the profile loads. */
export function useVerifiedEmployeeId(): string | null {
  const { user, isAuthenticated } = useAuth();
  return isAuthenticated ? verifiedEmployeeId(user) : null;
}
