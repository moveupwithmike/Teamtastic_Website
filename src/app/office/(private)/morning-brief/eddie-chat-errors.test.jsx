import {it,expect} from 'vitest';
import {friendlyError} from './eddie-chat';
it.each(['meta_request_failed','meta_response_unverified','meta_status_unconfirmed','meta_recovery_unconfirmed','ad_recovery_unconfirmed','ad_provider_receipt_unconfirmed','ad_control_completion_unconfirmed','ad_control_failure_receipt_failed'])('uncertain outcome %s cannot claim nothing changed',code=>{
 const text=friendlyError(code);expect(text).toContain('before trying again');expect(text).not.toContain('Nothing was changed');expect(text).toContain('Ads Manager');
});
it('explains the supported Meta setup without suggesting activation',()=>{expect(friendlyError('meta_adset_budget_or_stop_unverified')).toContain('activation is blocked');});
it.each(['manual_enrichment_action_uncertain','manual_enrichment_queue_failed','manual_enrichment_recovery_failed'])('enrichment outcome %s cannot encourage another paid lookup',code=>{
 const text=friendlyError(code);expect(text).toContain('do not');expect(text).not.toContain('Nothing was changed');expect(text).not.toContain('fresh confirmation');
});
