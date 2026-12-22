import { NextRequest, NextResponse } from 'next/server';
import { getAuthContext, checkPermissions } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { logAuditEvent } from '@/lib/audit';
import { parseTheme, resolveTheme } from '@/lib/organizationTheme';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthContext(req);
    const permission = checkPermissions(auth);
    if (!permission.isAllowed) return NextResponse.json({ success: false, message: permission.message }, { status: permission.statusCode, headers });
    const { db } = await connectToDatabase();
    // Reading branding never creates or modifies organisation records.
    const doc = await db.collection('organization_settings').findOne(
      { organizationId: auth.organizationId },
      { projection: { branding: 1, 'organization.name': 1, 'organization.logoUrl': 1 } },
    );
    return NextResponse.json({ success: true, data: {
      organizationId: auth.organizationId,
      name: doc?.organization?.name || 'Infinitive Cloud',
      logoUrl: doc?.organization?.logoUrl || '',
      theme: resolveTheme(doc?.branding),
      canManage: checkPermissions(auth, ['ADMIN', 'SUPER_ADMIN']).isAllowed,
    } }, { headers });
  } catch {
    return NextResponse.json({ success: false, message: 'Could not load organisation branding.' }, { status: 500, headers });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await getAuthContext(req);
    const permission = checkPermissions(auth, ['ADMIN', 'SUPER_ADMIN']);
    if (!permission.isAllowed) return NextResponse.json({ success: false, message: permission.message }, { status: permission.statusCode, headers });
    if (Number(req.headers.get('content-length')) > 2048) return NextResponse.json({ success: false, message: 'Theme request is too large.' }, { status: 413, headers });
    let theme;
    try {
      const body = await req.text();
      if (body.length > 2048) return NextResponse.json({ success: false, message: 'Theme request is too large.' }, { status: 413, headers });
      theme = parseTheme(JSON.parse(body));
    } catch {
      return NextResponse.json({ success: false, message: 'Choose a valid preset or a six-digit HEX colour.' }, { status: 400, headers });
    }
    const { db } = await connectToDatabase();
    // Separate top-level fields avoid overwriting company details or racing their existing save route.
    await db.collection('organization_settings').updateOne(
      { organizationId: auth.organizationId },
      { $set: { branding: theme, brandingUpdatedAt: new Date(), brandingUpdatedBy: auth.userId },
        $setOnInsert: { organizationId: auth.organizationId, createdAt: new Date() } },
      { upsert: true },
    );
    await logAuditEvent(req, 'UPDATE_ORGANIZATION_BRANDING', { details: { organizationId: auth.organizationId, theme } });
    return NextResponse.json({ success: true, data: theme }, { headers });
  } catch {
    return NextResponse.json({ success: false, message: 'Could not save the theme. Please try again.' }, { status: 500, headers });
  }
}
