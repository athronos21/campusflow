import 'package:shared_preferences/shared_preferences.dart';

/// Token storage.
///
/// NOTE: `shared_preferences` keeps values in plaintext app storage. Moving
/// these two keys to `flutter_secure_storage` (Android Keystore / iOS Keychain)
/// is the recommended hardening step for a release build; it could not be
/// added here because the package could not be fetched in this environment.
class StorageService {
  static const String _tokenKey = 'campusflow_jwt_token';
  static const String _refreshTokenKey = 'campusflow_refresh_token';
  static const String _userKey = 'campusflow_user_name';

  static Future<void> saveToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
  }

  static Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_tokenKey);
  }

  static Future<void> saveRefreshToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_refreshTokenKey, token);
  }

  static Future<String?> getRefreshToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_refreshTokenKey);
  }

  static Future<void> saveUserName(String name) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_userKey, name);
  }

  static Future<String?> getUserName() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_userKey);
  }

  static Future<void> clear() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
    await prefs.remove(_refreshTokenKey);
    await prefs.remove(_userKey);
  }
}