import type { Me } from '@auction/shared';
import { useOutletContext } from 'react-router';

/** The signed-in user. Works only on pages inside MembersOnly. */
export const useMe = () => useOutletContext<Me>();
