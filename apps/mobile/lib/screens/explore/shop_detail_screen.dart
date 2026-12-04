import 'package:flutter/material.dart';
import '../../core/constants/app_colors.dart';
import '../../core/utils/formatters.dart';
import '../../models/business.dart';
import '../../models/product.dart';
import '../../services/business_service.dart';
import '../../services/order_service.dart';
import '../../widgets/product_card.dart';
import '../orders/orders_screen.dart';

class ShopDetailScreen extends StatefulWidget {
  final Business business;

  const ShopDetailScreen({super.key, required this.business});

  @override
  State<ShopDetailScreen> createState() => _ShopDetailScreenState();
}

class _ShopDetailScreenState extends State<ShopDetailScreen> {
  List<Product> _products = [];
  bool _isLoading = true;
  final Map<String, int> _cart = {};

  @override
  void initState() {
    super.initState();
    _loadProducts();
  }

  Future<void> _loadProducts() async {
    setState(() => _isLoading = true);
    final results = await BusinessService.getProducts(businessId: widget.business.id);
    setState(() {
      _products = results.isNotEmpty ? results : _demoProducts();
      _isLoading = false;
    });
  }

  List<Product> _demoProducts() {
    final nameLower = widget.business.name.toLowerCase();
    if (nameLower.contains('stationery') || nameLower.contains('print') || nameLower.contains('thesis')) {
      return [
        Product(
          id: 'p-stat-1',
          businessId: widget.business.id,
          name: 'A4 Double-Sided Thesis Printing & Spiral Binding',
          description: 'High-speed laser printing with clear plastic cover.',
          priceMinor: 6000,
        ),
        Product(
          id: 'p-stat-2',
          businessId: widget.business.id,
          name: 'Casio Scientific Calculator FX-991ES',
          description: 'Approved for engineering & natural science exams.',
          priceMinor: 45000,
        ),
        Product(
          id: 'p-stat-3',
          businessId: widget.business.id,
          name: 'Examination Pen & Highlighter 5-Pack',
          description: 'Smooth writing ballpoint pens for campus tests.',
          priceMinor: 5000,
        ),
      ];
    } else if (nameLower.contains('tech') || nameLower.contains('electronic')) {
      return [
        Product(
          id: 'p-tech-1',
          businessId: widget.business.id,
          name: 'USB-C 65W Fast Laptop & Phone Charger',
          description: 'Universal fast charger compatible with Dell, Lenovo & Android.',
          priceMinor: 65000,
        ),
        Product(
          id: 'p-tech-2',
          businessId: widget.business.id,
          name: 'Kingston 64GB High-Speed USB 3.2 Drive',
          description: 'Metal body flash drive for lecture slides and assignments.',
          priceMinor: 38000,
        ),
      ];
    }

    return [
      Product(
        id: 'p-1',
        businessId: widget.business.id,
        name: 'Special Buna (Coffee)',
        description: 'Freshly brewed traditional Ethiopian coffee.',
        priceMinor: 2500,
      ),
      Product(
        id: 'p-2',
        businessId: widget.business.id,
        name: 'Ful with Egg and Bread',
        description: 'Hearty fava bean stew served with fresh bread.',
        priceMinor: 8000,
      ),
      Product(
        id: 'p-3',
        businessId: widget.business.id,
        name: 'Fresh Mango & Avocado Juice',
        description: 'Blended organic Ethiopian tropical fruits.',
        priceMinor: 6500,
      ),
    ];
  }

  int get _cartTotalMinor {
    int total = 0;
    for (var entry in _cart.entries) {
      final product = _products.firstWhere((p) => p.id == entry.key);
      total += product.priceMinor * entry.value;
    }
    return total;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(widget.business.name, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0.5,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
          : GridView.builder(
              padding: const EdgeInsets.all(12),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                crossAxisSpacing: 10,
                mainAxisSpacing: 10,
                childAspectRatio: 0.72,
              ),
              itemCount: _products.length,
              itemBuilder: (context, index) {
                final product = _products[index];
                final count = _cart[product.id] ?? 0;

                return ProductCard(
                  imageUrl: product.imageUrl,
                  name: product.name,
                  description: product.description,
                  priceText: Formatters.formatETB(product.priceMinor),
                  action: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (count > 0) ...[
                        GestureDetector(
                          onTap: () {
                            setState(() {
                              if (count > 1) {
                                _cart[product.id] = count - 1;
                              } else {
                                _cart.remove(product.id);
                              }
                            });
                          },
                          child: const Icon(Icons.remove_circle_outline, color: AppColors.danger, size: 26),
                        ),
                        SizedBox(
                          width: 22,
                          child: Text('$count', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                        ),
                      ],
                      GestureDetector(
                        onTap: () {
                          setState(() {
                            _cart[product.id] = count + 1;
                          });
                        },
                        child: const Icon(Icons.add_circle, color: AppColors.primary, size: 28),
                      ),
                    ],
                  ),
                );
              },
            ),
      bottomNavigationBar: _cart.isNotEmpty
          ? Container(
              padding: const EdgeInsets.all(16),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(top: BorderSide(color: AppColors.border)),
              ),
              child: SafeArea(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('Total (Pickup)', style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                        Text(
                          Formatters.formatETB(_cartTotalMinor),
                          style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: AppColors.textPrimary),
                        ),
                      ],
                    ),
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.primary,
                        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                      onPressed: () async {
                        final items = _cart.entries.map((e) {
                          final prod = _products.firstWhere((p) => p.id == e.key);
                          return {
                            'productId': prod.id,
                            'productName': prod.name,
                            'quantity': e.value,
                            'unitPriceMinor': prod.priceMinor,
                          };
                        }).toList();

                        final order = await OrderService.createOrder(
                          campusId: widget.business.campusId,
                          businessId: widget.business.id,
                          items: items,
                        );

                        if (context.mounted) {
                          setState(() => _cart.clear());
                          final shortId = order?.id.length != null && order!.id.length > 8 ? order.id.substring(0, 8).toUpperCase() : 'PENDING';
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text('Order #$shortId placed! Pay now in Orders tab via Campus Wallet or Telebirr.'),
                              backgroundColor: AppColors.success,
                              action: SnackBarAction(
                                label: 'View Orders',
                                textColor: Colors.white,
                                onPressed: () {
                                  Navigator.push(context, MaterialPageRoute(builder: (context) => const OrdersScreen()));
                                },
                              ),
                            ),
                          );
                        }
                      },
                      child: const Text('Confirm Pickup Order', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                    ),
                  ],
                ),
              ),
            )
          : null,
    );
  }
}
