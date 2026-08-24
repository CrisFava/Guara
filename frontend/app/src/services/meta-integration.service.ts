import { httpsCallable } from 'firebase/functions';
import type { FacebookAdsIntegration } from 'frontend-shared/models/meta-integration.model';
import { functions } from 'frontend-shared/utils/firebase.util';

export default class MetaIntegrationService {
  private static connectFacebookAdsCallable = httpsCallable<
    { companyId: string; code: string },
    FacebookAdsIntegration
  >(functions, 'connectFacebookAdsHandler');

  private static getFacebookAdsSettingsCallable = httpsCallable<
    { companyId: string },
    FacebookAdsIntegration | null
  >(functions, 'getFacebookAdsSettingsHandler');

  private static disconnectFacebookAdsCallable = httpsCallable<
    { companyId: string },
    void
  >(functions, 'disconnectFacebookAdsHandler');

  static async connectFacebookAds(
    companyId: string,
    code: string,
  ): Promise<FacebookAdsIntegration> {
    const r = await this.connectFacebookAdsCallable({ companyId, code });
    return r.data;
  }

  static async getFacebookAdsSettings(
    companyId: string,
  ): Promise<FacebookAdsIntegration | null> {
    const r = await this.getFacebookAdsSettingsCallable({ companyId });
    return r.data;
  }

  static async disconnectFacebookAds(companyId: string): Promise<void> {
    await this.disconnectFacebookAdsCallable({ companyId });
  }
}
