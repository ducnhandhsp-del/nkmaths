import { parseSystemCapabilitiesEnvelope, type SystemCapabilities } from '../../contracts/capabilities';
import type { SystemRepository } from '../../repositories/interfaces';
import { invokeAdminCallable } from '../../../firebase/callable';
import type { FirebaseClientConfig } from '../../../firebase/config';

export class FirebaseSystemRepository implements SystemRepository {
  constructor(private readonly config: FirebaseClientConfig) {}

  async getCapabilities(): Promise<SystemCapabilities> {
    const data = await invokeAdminCallable<undefined, unknown>(this.config, 'systemGetCapabilities', undefined);
    const envelope = parseSystemCapabilitiesEnvelope(data);
    if (!envelope.ok || !envelope.data) throw new Error(envelope.error?.message || 'Không tải được cấu hình backend.');
    return envelope.data;
  }
}
