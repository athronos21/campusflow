import 'package:dio/dio.dart';
import 'package:dio_cache_interceptor/dio_cache_interceptor.dart';
import 'api_endpoints.dart';
import '../../services/storage_service.dart';

class ApiClient {
  static Future<bool>? _refreshInFlight;

  static Future<bool> _refreshTokenOnce() {
    final existing = _refreshInFlight;
    if (existing != null) return existing;
    final future = _performRefresh();
    _refreshInFlight = future;
    return future.whenComplete(() => _refreshInFlight = null);
  }

  static Future<bool> _performRefresh() async {
    final refreshToken = await StorageService.getRefreshToken();
    if (refreshToken == null || refreshToken.isEmpty) return false;

    try {
      // Bare Dio: this request must not go through the auth interceptor.
      final response = await Dio(BaseOptions(baseUrl: ApiEndpoints.baseUrl)).post(
        ApiEndpoints.refresh,
        data: {'refreshToken': refreshToken},
      );
      final data = response.data;
      final accessToken = data is Map ? data['accessToken'] : null;
      final newRefreshToken = data is Map ? data['refreshToken'] : null;
      if (accessToken is! String || newRefreshToken is! String) return false;

      await StorageService.saveToken(accessToken);
      await StorageService.saveRefreshToken(newRefreshToken);
      return true;
    } catch (_) {
      // Refresh token is invalid/expired: force a clean re-login.
      await StorageService.clear();
      return false;
    }
  }

  static final Dio _dio = Dio(
    BaseOptions(
      baseUrl: ApiEndpoints.baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 10),
      sendTimeout: const Duration(seconds: 10),
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip, deflate',
      },
      // Only 2xx is success. With the previous `status < 500` check, 401/403/404
      // resolved as ordinary responses and callers silently rendered error
      // bodies as data (and never logged out on an expired token).
      validateStatus: (status) => status != null && status >= 200 && status < 300,
    ),
  );

  static bool _interceptorAdded = false;

  static Dio get client {
    if (!_interceptorAdded) {
      _interceptorAdded = true;

      // Auth interceptor: attach bearer token from secure storage
      _dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) async {
            try {
              final token = await StorageService.getToken().timeout(
                const Duration(seconds: 2),
                onTimeout: () => null,
              );
              if (token != null && token.isNotEmpty) {
                options.headers['Authorization'] = 'Bearer $token';
              }
            } catch (_) {}
            return handler.next(options);
          },
          onError: (DioException e, handler) async {
            // An expired access token is recoverable: exchange the refresh
            // token once, then replay the original request.
            if (e.response?.statusCode == 401) {
              final refreshed = await _refreshTokenOnce();
              if (refreshed) {
                final requestOptions = e.requestOptions;
                final retried = await _dio.fetch<dynamic>(requestOptions);
                return handler.resolve(retried);
              }
            }
            return handler.next(e);
          },
        ),
      );

      // Response cache interceptor: caches GET responses to cut redundant
      // calls on slow/expensive mobile networks.
      // The cache key includes the Authorization header so cached responses
      // can never be served across user sessions on a shared device.
      // Keep the stale window short: wallet/order screens must not show
      // minutes-old balances.
      _dio.interceptors.add(
        DioCacheInterceptor(
          options: CacheOptions(
            store: MemCacheStore(),
            policy: CachePolicy.request,
            hitCacheOnErrorExcept: [401, 403, 404, 409, 422, 429, 500],
            maxStale: const Duration(seconds: 60),
            keyBuilder: (request) {
              final auth = request.headers['Authorization']?.toString() ?? 'anonymous';
              return '${request.method}:${request.uri}:$auth';
            },
          ),
        ),
      );
    }
    return _dio;
  }

  /// Instance methods
  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    Options? options,
    bool cache = true,
  }) {
    return client.get<T>(
      path,
      queryParameters: queryParameters,
      options: options,
    );
  }

  Future<Response<T>> post<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
  }) {
    return client.post<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
    );
  }

  Future<Response<T>> put<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
  }) {
    return client.put<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
    );
  }

  Future<Response<T>> patch<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
  }) {
    return client.patch<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
    );
  }

  Future<Response<T>> delete<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
  }) {
    return client.delete<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
    );
  }
}
