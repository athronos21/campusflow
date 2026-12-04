import '../api/api_endpoints.dart';

/// Resolves an API-relative media path (e.g. `/uploads/products/buna.jpg`)
/// against the API origin. Mirrors `resolveMediaUrl` in apps/web.
///
/// Returns null for null/empty input, passes through absolute URLs
/// (http/https/data:), and otherwise prepends the API origin with the
/// `/api/v1` suffix stripped.
String? resolveMediaUrl(String? path) {
  if (path == null || path.isEmpty) return null;
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  final origin = ApiEndpoints.baseUrl.replaceAll(RegExp(r'/api/v1/?$'), '');
  return '$origin${path.startsWith('/') ? path : '/$path'}';
}
