import 'package:dio/dio.dart';
import 'package:dio_cache_interceptor/dio_cache_interceptor.dart';
import 'api_endpoints.dart';
import '../../services/storage_service.dart';

class ApiClient {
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
      // Connection pooling: keep connections alive for reuse
      validateStatus: (status) => status != null && status < 500,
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
          onError: (DioException e, handler) {
            return handler.next(e);
          },
        ),
      );

      // Response cache interceptor: cache GET responses for 5 minutes
      // Reduces redundant API calls on slow or expensive mobile networks
      _dio.interceptors.add(
        DioCacheInterceptor(
          options: CacheOptions(
            store: DioCacheStore(),
            policy: CachePolicy.request,
            hitCacheOnErrorExcept: [401, 403, 404, 409, 422, 429, 500],
            maxStale: const Duration(minutes: 5),
            defaultMaxAge: const Duration(minutes: 5),
            allowPostMethodCaching: false,
            allowPutMethodCaching: false,
            allowDeleteMethodCaching: false,
            allowPatchMethodCaching: false,
            cacheRequestWithQuery: true,
            cacheRequestWithBody: false,
            cipher: null,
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
