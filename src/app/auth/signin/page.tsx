import { redirect } from 'next/navigation';

// Ancienne page de connexion : la seule page de connexion est désormais /login.
export default function SignInPage() {
  redirect('/login');
}
