import { redirect } from 'next/navigation';

// Normal root requests are rewritten to the authenticated Node document route.
export function GET() { redirect('/login'); }
