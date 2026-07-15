import { parseSystemCapabilitiesEnvelope, type SystemCapabilities } from '../../contracts/capabilities';
import type { SystemRepository } from '../../repositories/interfaces';
import { getFirebaseFunctions } from '../../../firebase/functions';
import type { FirebaseClientConfig } from '../../../firebase/config';

export class FirebaseSystemRepository implements SystemRepository {
  constructor(private readonly config: FirebaseClientConfig) {}

  async getCapabilities(): Promise<SystemCapabilities> {
    const functions = await getFirebaseFunctions('admin', this.config);
    const { httpsCallable } = await import('firebase/functions');
    const result = await httpsCallable<undefined, unknown>(functions, 'systemGetCapabilities')();
    const envelope = parseSystemCapabilitiesEnvelope(result.data);
    if (!envelope.ok || !envelope.data) throw new Error(envelope.error?.message || 'Không tải được cấu hình backend.');
    return envelope.data;
  }
}
