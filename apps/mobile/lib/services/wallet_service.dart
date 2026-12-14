import '../core/api/api_client.dart';
import '../core/api/api_endpoints.dart';

class WalletService {
  final ApiClient _apiClient = ApiClient();

  Future<Map<String, dynamic>?> getMyWallet() async {
    try {
      final response = await _apiClient.get(ApiEndpoints.walletMe);
      return response.data as Map<String, dynamic>?;
    } catch (e) {
      print('WalletService getMyWallet error: $e');
      return null;
    }
  }

  Future<Map<String, dynamic>> transfer({
    required String recipientIdentifier,
    required dynamic amountMinor,
    String description = 'P2P Transfer',
  }) async {
    final response = await _apiClient.post(
      ApiEndpoints.walletTransfer,
      data: {
        'recipientIdentifier': recipientIdentifier,
        'amountMinor': amountMinor,
        'description': description,
      },
    );
    return response.data as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> topup({
    required String provider,
    required dynamic amountMinor,
  }) async {
    final response = await _apiClient.post(
      ApiEndpoints.walletTopup,
      data: {
        'provider': provider,
        'amountMinor': amountMinor,
      },
    );
    return response.data as Map<String, dynamic>;
  }

  /// Credit the wallet from a bank/mobile-money reference that has been
  /// verified server-side (Verify.ET). This is the student top-up path.
  Future<Map<String, dynamic>> verifyTopup({
    required String provider,
    required String reference,
    required dynamic amountMinor,
  }) async {
    final response = await _apiClient.post(
      ApiEndpoints.walletTopupVerify,
      data: {
        'provider': provider,
        'reference': reference,
        'amountMinor': amountMinor,
      },
    );
    return response.data as Map<String, dynamic>;
  }
}
