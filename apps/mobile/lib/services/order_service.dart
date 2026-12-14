import '../core/api/api_client.dart';
import '../core/api/api_endpoints.dart';
import '../models/order.dart';

class OrderService {
  static Future<List<Order>> getMyOrders() async {
    try {
      final response = await ApiClient.client.get(ApiEndpoints.myOrders);
      final List<dynamic> list = response.data is List ? response.data : [];
      return list.map((o) => Order.fromJson(o)).toList();
    } catch (e) {
      print('Fetch my orders error: $e');
      return [];
    }
  }

  static Future<Order?> createOrder({
    required String campusId,
    required String businessId,
    required List<Map<String, dynamic>> items,
  }) async {
    final response = await ApiClient.client.post(
      ApiEndpoints.orders,
      data: {
        'campusId': campusId,
        'businessId': businessId,
        'items': items,
      },
    );
    return Order.fromJson(response.data);
  }

  static Future<Map<String, dynamic>> initializePayment(String orderId, {String provider = 'telebirr'}) async {
    final response = await ApiClient.client.post(
      ApiEndpoints.paymentsInitialize,
      data: {
        'orderId': orderId,
        'provider': provider,
      },
    );
    return Map<String, dynamic>.from(response.data);
  }

  static Future<Map<String, dynamic>> verifyPayment(String reference) async {
    final response = await ApiClient.client.post('${ApiEndpoints.paymentsVerify}/$reference');
    return Map<String, dynamic>.from(response.data);
  }

  /// Pay for an order from the Campus wallet (atomic, server-side).
  static Future<Map<String, dynamic>> payFromWallet(String orderId) async {
    final response = await ApiClient.client.post('${ApiEndpoints.orders}/$orderId/pay-wallet');
    return Map<String, dynamic>.from(response.data);
  }
}
