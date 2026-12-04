import 'package:flutter/material.dart';
import '../core/constants/app_colors.dart';
import '../core/utils/media_url.dart';

/// AliExpress-style product card: photo-dominant square tile, bold deal price,
/// compact meta, optional badge and action slot. Price & photo only.
class ProductCard extends StatelessWidget {
  final String? imageUrl;
  final String name;
  final String? description;
  final String priceText;
  final Widget? badge;
  final Widget? meta;
  final Widget? action;

  const ProductCard({
    super.key,
    this.imageUrl,
    required this.name,
    this.description,
    required this.priceText,
    this.badge,
    this.meta,
    this.action,
  });

  @override
  Widget build(BuildContext context) {
    final src = resolveMediaUrl(imageUrl);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Container(
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF1C1917) : Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: isDark ? const Color(0xFF292524) : AppColors.border),
        boxShadow: isDark ? AppColors.darkAmbientShadow : AppColors.ambientShadow,
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Stack(
            children: [
              AspectRatio(
                aspectRatio: 1,
                child: src != null
                    ? Image.network(
                        src,
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => _fallback(),
                        loadingBuilder: (context, child, progress) {
                          if (progress == null) return child;
                          return Container(color: AppColors.muted, child: const Center(child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))));
                        },
                      )
                    : _fallback(),
              ),
              if (badge != null)
                Positioned(top: 8, left: 8, child: badge!),
            ],
          ),
          Padding(
            padding: const EdgeInsets.all(10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    height: 1.25,
                    color: isDark ? const Color(0xFFF5F3EE) : AppColors.textPrimary,
                  ),
                ),
                if (description != null && description!.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    description!,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11, color: isDark ? const Color(0xFFA8A29E) : AppColors.textMuted),
                  ),
                ],
                const SizedBox(height: 8),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            priceText,
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w900,
                              color: isDark ? const Color(0xFFFBBF24) : AppColors.secondary,
                            ),
                          ),
                          if (meta != null) ...[const SizedBox(height: 2), DefaultTextStyle(style: TextStyle(fontSize: 10, color: isDark ? const Color(0xFFA8A29E) : AppColors.textMuted), child: meta!)],
                        ],
                      ),
                    ),
                    if (action != null) action!,
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _fallback() {
    return Container(
      decoration: const BoxDecoration(gradient: AppColors.canopyGradient),
      child: const Center(
        child: Icon(Icons.storefront_outlined, color: Color(0xB3FFFFFF), size: 36),
      ),
    );
  }
}
