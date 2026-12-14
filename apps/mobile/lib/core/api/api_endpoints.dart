import 'package:flutter/foundation.dart';

class ApiEndpoints {
  // Override at build time for real devices / staging / production:
  //   flutter run  --dart-define=API_BASE_URL=https://api.example.com/api/v1
  //   flutter build apk --dart-define=API_BASE_URL=https://api.example.com/api/v1
  // Defaults target the Android emulator (10.0.2.2) or the browser (localhost).
  static const String _configuredBaseUrl =
      String.fromEnvironment('API_BASE_URL', defaultValue: '');

  static const String baseUrl = _configuredBaseUrl != ''
      ? _configuredBaseUrl
      : (kIsWeb ? 'http://localhost:4000/api/v1' : 'http://10.0.2.2:4000/api/v1');

  // Auth
  static const String login = '/auth/login';
  static const String register = '/auth/register';
  static const String refresh = '/auth/refresh';
  static const String me = '/users/me';

  // Campus & Directory
  static const String campuses = '/campuses';
  static const String businesses = '/businesses';
  static const String products = '/products';

  // Orders
  static const String orders = '/orders';
  static const String myOrders = '/orders/my-orders';

  // Bookings
  static const String bookings = '/bookings';
  static const String myBookings = '/bookings/my-bookings';

  // Transport
  static const String transportTrips = '/transport/trips';
  static const String transportReservations = '/transport/reservations';
  static const String transportMyReservations = '/transport/reservations/my';

  // Housing
  static const String housingListings = '/housing/listings';
  static const String housingViewings = '/housing/viewings';
  static const String housingMyViewings = '/housing/viewings/my';

  // Events
  static const String events = '/events';
  static const String myEventRsvps = '/events/rsvps/my';

  // Learning Resources
  static const String learningResources = '/learning/resources';

  // Payments (Telebirr & CBE Birr)
  static const String paymentsInitialize = '/payments/initialize';
  static const String paymentsVerify = '/payments/verify';

  // Wallet
  static const String walletMe = '/wallet/me';
  static const String walletTransfer = '/wallet/transfer';
  static const String walletTopup = '/wallet/topup';
  static const String walletTopupVerify = '/wallet/topup/verify';

  // Cafeteria Dining
  static const String cafeteriaPass = '/cafeteria/pass';
  static const String cafeteriaVerify = '/cafeteria/verify';
  static const String cafeteriaScan = '/cafeteria/scan';

  // Student Digital ID
  static const String studentMe = '/student/me';
  static const String studentVerify = '/student/verify';

  // Announcements
  static const String announcements = '/announcements';

  // Campus AI Assistant
  static const String assistantQuery = '/assistant/query';
}
