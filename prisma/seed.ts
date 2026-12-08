import { PrismaService } from '@prisma/client';

const prisma = new PrismaService();

async function main() {
  // Skip seed in production
  if (process.env.NODE_ENV === 'production') {
    console.log('Skipping seed in production environment');
    return;
  }

  // 1. Create Pilot Campus
  const haramaya = await prisma.campus.upsert({
    where: { slug: 'haramaya-main' },
    update: {},
    create: {
      name: 'Haramaya University - Main Campus',
      slug: 'haramaya-main',
      city: 'Haramaya',
      isActive: true,
    },
  });
  console.log(`Campus established: ${haramaya.name} (${haramaya.id})`);

  // 2. Create Users
  // Valid bcrypt hash for demo password 'password123'
  const defaultPasswordHash = '$2b$10$PkLoAcKyfZkPM1XVwq7lX.LPxXvyTTJuWNdEOsk4RriXbqSBhdWEG';

  const adminUser = await prisma.user.upsert({
    where: { email: 'admin@campusflow.et' },
    update: { passwordHash: defaultPasswordHash },
    create: {
      email: 'admin@campusflow.et',
      displayName: 'System Admin',
      status: 'active',
      passwordHash: defaultPasswordHash,
      memberships: {
        create: {
          campusId: haramaya.id,
          role: CampusRole.campus_admin,
        },
      },
    },
  });

  const merchantUser = await prisma.user.upsert({
    where: { email: 'merchant@haramayacafe.et' },
    update: { passwordHash: defaultPasswordHash },
    create: {
      email: 'merchant@haramayacafe.et',
      phone: '+251911223344',
      displayName: 'Abebe Merchant',
      status: 'active',
      passwordHash: defaultPasswordHash,
      memberships: {
        create: {
          campusId: haramaya.id,
          role: CampusRole.merchant,
        },
      },
    },
  });

  const studentUser = await prisma.user.upsert({
    where: { email: 'student@haramaya.edu.et' },
    update: { passwordHash: defaultPasswordHash },
    create: {
      email: 'student@haramaya.edu.et',
      phone: '+251922334455',
      displayName: 'Tigist Haile',
      status: 'active',
      passwordHash: defaultPasswordHash,
      memberships: {
        create: {
          campusId: haramaya.id,
          role: CampusRole.student,
        },
      },
    },
  });

  const driverUser = await prisma.user.upsert({
    where: { email: 'driver@campusflow.et' },
    update: { passwordHash: defaultPasswordHash },
    create: {
      email: 'driver@campusflow.et',
      phone: '+251933445566',
      displayName: 'Mulualem Tesfaye',
      status: 'active',
      passwordHash: defaultPasswordHash,
      memberships: {
        create: {
          campusId: haramaya.id,
          role: CampusRole.driver,
        },
      },
    },
  });
  console.log('Test users created (admin, merchant, student)');

  // 3. Create Categories
  const foodCategory = await prisma.category.upsert({
    where: {
      campusId_slug: {
        campusId: haramaya.id,
        slug: 'food-drinks',
      },
    },
    update: {},
    create: {
      campusId: haramaya.id,
      name: 'Food & Drinks',
      slug: 'food-drinks',
    },
  });

  const printingCategory = await prisma.category.upsert({
    where: {
      campusId_slug: {
        campusId: haramaya.id,
        slug: 'printing-supplies',
      },
    },
    update: {},
    create: {
      campusId: haramaya.id,
      name: 'Printing & Stationery',
      slug: 'printing-supplies',
    },
  });

  // 4. Create Pilot Business
  let business = await prisma.business.findFirst({
    where: { name: 'Haramaya Campus Cafe & Snack', campusId: haramaya.id },
  });

  if (!business) {
    business = await prisma.business.create({
      data: {
        campusId: haramaya.id,
        ownerId: merchantUser.id,
        name: 'Haramaya Campus Cafe & Snack',
        description: 'Fresh coffee, snacks, breakfast, and fast food near Student Lounge.',
        type: BusinessType.lounge,
        status: BusinessStatus.verified,
        products: {
          create: [
            {
              name: 'Special Buna (Coffee)',
              description: 'Freshly brewed traditional Ethiopian coffee.',
              imageUrl: '/uploads/products/buna.jpg',
              priceMinor: BigInt(2500), // 25.00 ETB
              currency: 'ETB',
              isAvailable: true,
              categoryId: foodCategory.id,
            },
            {
              name: 'Ful with Egg and Bread',
              description: 'Hearty fava bean stew served with fresh bread.',
              imageUrl: '/uploads/products/ful-egg-bread.jpg',
              priceMinor: BigInt(8000), // 80.00 ETB
              currency: 'ETB',
              isAvailable: true,
              categoryId: foodCategory.id,
            },
          ],
        },
      },
    });
    console.log(`Pilot business seeded: ${business.name}`);
  } else if (business.type === BusinessType.shop) {
    business = await prisma.business.update({
      where: { id: business.id },
      data: { type: BusinessType.lounge },
    });
    console.log(`Updated business type to lounge: ${business.name}`);
  }

  let stationeryBiz = await prisma.business.findFirst({
    where: { name: 'Afras Campus Stationery & Thesis Binding', campusId: haramaya.id },
  });

  if (!stationeryBiz) {
    stationeryBiz = await prisma.business.create({
      data: {
        campusId: haramaya.id,
        ownerId: merchantUser.id,
        name: 'Afras Campus Stationery & Thesis Binding',
        description: 'Official academic printing, color photocopying, spiral and hardcover thesis binding.',
        type: BusinessType.stationery,
        status: BusinessStatus.verified,
        products: {
          create: [
            {
              name: 'A4 Double-Sided Thesis Printing & Spiral Binding',
              description: 'Laser high-speed printing with protective transparent cover.',
              imageUrl: '/uploads/products/thesis-binding.jpg',
              priceMinor: BigInt(6000), // 60.00 ETB
              currency: 'ETB',
              isAvailable: true,
              categoryId: printingCategory.id,
            },
            {
              name: 'Casio Scientific Calculator FX-991ES',
              description: 'Essential calculator for engineering and science faculties.',
              imageUrl: '/uploads/products/casio-calculator.jpg',
              priceMinor: BigInt(45000), // 450.00 ETB
              currency: 'ETB',
              isAvailable: true,
              categoryId: printingCategory.id,
            },
            {
              name: 'Examination Pen & Highlighter 5-Pack',
              description: 'Smooth writing ballpoint pens approved for university exams.',
              imageUrl: '/uploads/products/exam-pens.jpg',
              priceMinor: BigInt(5000), // 50.00 ETB
              currency: 'ETB',
              isAvailable: true,
              categoryId: printingCategory.id,
            },
          ],
        },
      },
    });
    console.log(`Stationery business seeded: ${stationeryBiz.name}`);
  } else if (stationeryBiz.type === BusinessType.shop) {
    stationeryBiz = await prisma.business.update({
      where: { id: stationeryBiz.id },
      data: { type: BusinessType.stationery },
    });
    console.log(`Updated business type to stationery: ${stationeryBiz.name}`);
  }

  let techBiz = await prisma.business.findFirst({
    where: { name: 'Haramaya Campus Tech & Electronics', campusId: haramaya.id },
  });

  if (!techBiz) {
    techBiz = await prisma.business.create({
      data: {
        campusId: haramaya.id,
        ownerId: merchantUser.id,
        name: 'Haramaya Campus Tech & Electronics',
        description: 'Student laptop diagnostics, software reinstallation, phone repairs, and charger sales.',
        type: BusinessType.shop,
        status: BusinessStatus.verified,
        products: {
          create: [
            {
              name: 'Laptop OS & Software Diagnostics',
              description: 'Virus removal, Windows/Linux dual boot, and driver restoration.',
              imageUrl: '/uploads/products/laptop-diagnostics.jpg',
              priceMinor: BigInt(15000), // 150.00 ETB
              currency: 'ETB',
              isAvailable: true,
              categoryId: printingCategory.id,
            },
            {
              name: 'Fast Charging USB-C Data Cable (65W)',
              description: 'Braided durable cable for laptops and smartphones.',
              imageUrl: '/uploads/products/usbc-cable.jpg',
              priceMinor: BigInt(18000), // 180.00 ETB
              currency: 'ETB',
              isAvailable: true,
              categoryId: printingCategory.id,
            },
          ],
        },
      },
    });
    console.log(`Tech repair business seeded: ${techBiz.name}`);
  }

  // Ensure every business has a full menu catalog (>10 items each).
  // Idempotent: creates missing products and backfills imageUrl on existing rows.
  const menuCatalog: Array<{
    businessName: string;
    categoryId: string;
    products: Array<{ name: string; description: string; priceMinor: bigint; imageUrl: string }>;
  }> = [
    {
      businessName: 'Haramaya Campus Cafe & Snack',
      categoryId: foodCategory.id,
      products: [
        { name: 'Special Buna (Coffee)', description: 'Freshly brewed traditional Ethiopian coffee.', priceMinor: BigInt(2500), imageUrl: '/uploads/products/buna.jpg' },
        { name: 'Ful with Egg and Bread', description: 'Hearty fava bean stew served with fresh bread.', priceMinor: BigInt(8000), imageUrl: '/uploads/products/ful-egg-bread.jpg' },
        { name: 'Kitfo (Minced Beef, Mild)', description: 'Traditional Ethiopian kitfo served with injera.', priceMinor: BigInt(12000), imageUrl: '/uploads/products/kitfo.jpg' },
        { name: 'Beef Tibs', description: 'Sautéed beef cubes with onions, peppers, and rosemary.', priceMinor: BigInt(14000), imageUrl: '/uploads/products/tibs.jpg' },
        { name: 'Gomen (Collard Greens)', description: 'Slow-cooked collard greens with garlic and ginger.', priceMinor: BigInt(9000), imageUrl: '/uploads/products/gomen.jpg' },
        { name: 'Firfir (Spiced Shredded Flatbread)', description: 'Fiery firfir with berbere and served with yogurt.', priceMinor: BigInt(9500), imageUrl: '/uploads/products/firfir.jpg' },
        { name: 'Sizzling Tibs Platter', description: 'Large sharing platter of tibs with onions and awaze.', priceMinor: BigInt(22000), imageUrl: '/uploads/products/sizzling-tibs.jpg' },
        { name: 'Berbere Chicken', description: 'Grilled chicken breast coated in house berbere spice.', priceMinor: BigInt(13000), imageUrl: '/uploads/products/berbere-chicken.jpg' },
        { name: 'Macaroni Cheese Bake', description: 'Baked macaroni with a creamy cheese sauce.', priceMinor: BigInt(11000), imageUrl: '/uploads/products/mac-cheese.jpg' },
        { name: 'Ijuice (Papaya & Avocado)', description: 'Refreshing blended Ethiopian-style juice.', priceMinor: BigInt(6000), imageUrl: '/uploads/products/ijus.jpg' },
        { name: 'Mango Juice', description: 'Fresh mango juice, no added sugar.', priceMinor: BigInt(5500), imageUrl: '/uploads/products/mango-juice.jpg' },
        { name: 'Sambusa (6 Pieces)', description: 'Crispy fried pastries stuffed with spiced lentils.', priceMinor: BigInt(7000), imageUrl: '/uploads/products/sambusa.jpg' },
        { name: 'Croissant & Tea Breakfast', description: 'Fresh croissant with a cup of Ethiopian tea.', priceMinor: BigInt(8500), imageUrl: '/uploads/products/croissant-tea.jpg' },
      ],
    },
    {
      businessName: 'Afras Campus Stationery & Thesis Binding',
      categoryId: printingCategory.id,
      products: [
        { name: 'A4 Double-Sided Thesis Printing & Spiral Binding', description: 'Laser high-speed printing with protective transparent cover.', priceMinor: BigInt(6000), imageUrl: '/uploads/products/thesis-binding.jpg' },
        { name: 'Casio Scientific Calculator FX-991ES', description: 'Essential calculator for engineering and science faculties.', priceMinor: BigInt(45000), imageUrl: '/uploads/products/casio-calculator.jpg' },
        { name: 'Examination Pen & Highlighter 5-Pack', description: 'Smooth writing ballpoint pens approved for university exams.', priceMinor: BigInt(5000), imageUrl: '/uploads/products/exam-pens.jpg' },
        { name: 'A4 Color Photocopy (50 Pages)', description: 'Vivid color copies on premium 80gsm paper.', priceMinor: BigInt(7500), imageUrl: '/uploads/products/photocopy.jpg' },
        { name: 'Hardcover Thesis Binding', description: 'Premium hardcover binding with gold-foil title.', priceMinor: BigInt(18000), imageUrl: '/uploads/products/hardcover.jpg' },
        { name: 'A4 Laminating (per sheet)', description: 'Durable thermal lamination for documents and photos.', priceMinor: BigInt(4000), imageUrl: '/uploads/products/laminating.jpg' },
        { name: 'A4 Graph Paper Notebook', description: '100-page squared notebook for engineering drawings.', priceMinor: BigInt(6500), imageUrl: '/uploads/products/graph-notebook.jpg' },
        { name: 'Scientific Ruler 30cm', description: 'Transparent ruler with cm/mm and inch markings.', priceMinor: BigInt(3500), imageUrl: '/uploads/products/ruler.jpg' },
        { name: 'Geometry Set (Compass & Protractor)', description: 'Complete drafting set for technical drawing.', priceMinor: BigInt(12000), imageUrl: '/uploads/products/geometry-set.jpg' },
        { name: 'Whiteboard Markers 4-Pack', description: 'Low-odor dry-erase markers in assorted colors.', priceMinor: BigInt(4500), imageUrl: '/uploads/products/markers.jpg' },
        { name: 'Heavy-Duty Stapler & Staples', description: 'Desktop stapler with 1000 stainless staples.', priceMinor: BigInt(8000), imageUrl: '/uploads/products/stapler.jpg' },
        { name: 'Eraser & Correction Fluid Set', description: 'School-grade eraser with quick-dry correction pen.', priceMinor: BigInt(3000), imageUrl: '/uploads/products/eraser.jpg' },
      ],
    },
    {
      businessName: 'Haramaya Campus Tech & Electronics',
      categoryId: printingCategory.id,
      products: [
        { name: 'Laptop OS & Software Diagnostics', description: 'Virus removal, Windows/Linux dual boot, and driver restoration.', priceMinor: BigInt(15000), imageUrl: '/uploads/products/laptop-diagnostics.jpg' },
        { name: 'Fast Charging USB-C Data Cable (65W)', description: 'Braided durable cable for laptops and smartphones.', priceMinor: BigInt(18000), imageUrl: '/uploads/products/usbc-cable.jpg' },
        { name: 'Phone Screen Replacement (iPhone 11)', description: 'OEM-quality LCD assembly with 30-day warranty.', priceMinor: BigInt(55000), imageUrl: '/uploads/products/phone-screen.jpg' },
        { name: 'RAM Upgrade to 8GB DDR4', description: 'Installation of 8GB laptop memory stick.', priceMinor: BigInt(12000), imageUrl: '/uploads/products/ram-upgrade.jpg' },
        { name: 'SSD Upgrade 512GB', description: 'Cloning and installation of a 512GB SATA SSD.', priceMinor: BigInt(28000), imageUrl: '/uploads/products/ssd-upgrade.jpg' },
        { name: 'Wireless Optical Mouse', description: '2.4GHz wireless mouse with silent clicks.', priceMinor: BigInt(15000), imageUrl: '/uploads/products/mouse.jpg' },
        { name: 'USB Flash Drive 64GB', description: 'USB 3.0 flash drive for assignments and backups.', priceMinor: BigInt(22000), imageUrl: '/uploads/products/flash-drive.jpg' },
        { name: 'Laptop Cooling Pad', description: 'Dual-fan cooling pad with adjustable height.', priceMinor: BigInt(14000), imageUrl: '/uploads/products/cooling-pad.jpg' },
        { name: 'Fast Charger 25W USB-C', description: 'PD-compatible fast charger for phones and tablets.', priceMinor: BigInt(16000), imageUrl: '/uploads/products/charger.jpg' },
        { name: 'Wired Earphones with Mic', description: 'In-ear earphones with inline microphone.', priceMinor: BigInt(9000), imageUrl: '/uploads/products/earphones.jpg' },
        { name: 'Power Bank 10000mAh', description: 'Slim power bank with dual USB outputs.', priceMinor: BigInt(32000), imageUrl: '/uploads/products/power-bank.jpg' },
        { name: 'HDMI Cable 2m', description: 'High-speed HDMI cable for projectors and monitors.', priceMinor: BigInt(13000), imageUrl: '/uploads/products/hdmi.jpg' },
      ],
    },
  ];

  for (const shop of menuCatalog) {
    const biz = await prisma.business.findFirst({
      where: { name: shop.businessName, campusId: haramaya.id },
    });
    if (!biz) continue;
    for (const item of shop.products) {
      const existing = await prisma.product.findFirst({
        where: { businessId: biz.id, name: item.name },
      });
      if (!existing) {
        await prisma.product.create({
          data: {
            businessId: biz.id,
            categoryId: shop.categoryId,
            name: item.name,
            description: item.description,
            imageUrl: item.imageUrl,
            priceMinor: item.priceMinor,
            currency: 'ETB',
            isAvailable: true,
          },
        });
      } else if (!existing.imageUrl) {
        await prisma.product.update({
          where: { id: existing.id },
          data: { imageUrl: item.imageUrl },
        });
      }
    }
  }

  // 5. Create Welcome Announcement
  const existingAnnouncement = await prisma.announcement.findFirst({
    where: { campusId: haramaya.id, title: 'Welcome to CampusFlow Pilot at Haramaya University!' },
  });
  if (!existingAnnouncement) {
    await prisma.announcement.create({
      data: {
        campusId: haramaya.id,
        authorId: adminUser.id,
        title: 'Welcome to CampusFlow Pilot at Haramaya University!',
        body: 'CampusFlow is live for testing. Browse campus food, discover verified campus merchants, book intercity transport, and place pickup orders directly.',
        publishedAt: new Date(),
      },
    });
  }

  // 6. Create Transport Operators & Routes (Service 02)
  console.log('Seeding Transport routes and trips...');
  let studentShuttle = await prisma.transportOperator.findFirst({
    where: { name: 'Haramaya Student Union Express' },
  });
  if (!studentShuttle) {
    studentShuttle = await prisma.transportOperator.create({
      data: {
        name: 'Haramaya Student Union Express',
        phone: '+251915001122',
        email: 'transport@haramaya.edu.et',
        isActive: true,
      },
    });
  }

  let selamBus = await prisma.transportOperator.findFirst({
    where: { name: 'Selam Bus Line' },
  });
  if (!selamBus) {
    selamBus = await prisma.transportOperator.create({
      data: {
        name: 'Selam Bus Line',
        phone: '+251115512244',
        email: 'info@selambus.et',
        isActive: true,
      },
    });
  }

  let routeDireDawa = await prisma.transportRoute.findFirst({
    where: { campusId: haramaya.id, origin: 'Haramaya Main Campus', destination: 'Dire Dawa' },
  });
  if (!routeDireDawa) {
    routeDireDawa = await prisma.transportRoute.create({
      data: {
        campusId: haramaya.id,
        origin: 'Haramaya Main Campus',
        destination: 'Dire Dawa',
        departureStation: 'Main Campus Terminal Gate 1',
        arrivalStation: 'Gada Square Station, Dire Dawa',
        distanceKm: 45,
        estimatedDurationMin: 50,
        isActive: true,
      },
    });
  }

  let routeHarar = await prisma.transportRoute.findFirst({
    where: { campusId: haramaya.id, origin: 'Haramaya Main Campus', destination: 'Harar' },
  });
  if (!routeHarar) {
    routeHarar = await prisma.transportRoute.create({
      data: {
        campusId: haramaya.id,
        origin: 'Haramaya Main Campus',
        destination: 'Harar',
        departureStation: 'Main Campus Terminal Gate 1',
        arrivalStation: 'Ras Makonnen Square, Harar',
        distanceKm: 20,
        estimatedDurationMin: 30,
        isActive: true,
      },
    });
  }

  let routeAddis = await prisma.transportRoute.findFirst({
    where: { campusId: haramaya.id, origin: 'Haramaya Main Campus', destination: 'Addis Ababa' },
  });
  if (!routeAddis) {
    routeAddis = await prisma.transportRoute.create({
      data: {
        campusId: haramaya.id,
        origin: 'Haramaya Main Campus',
        destination: 'Addis Ababa',
        departureStation: 'Haramaya Administration Gate',
        arrivalStation: 'Meskel Square Terminal, Addis Ababa',
        distanceKm: 510,
        estimatedDurationMin: 540,
        isActive: true,
      },
    });
  }

  // Delete old trips to avoid conflicts and ensure fresh upcoming trips
  await prisma.trip.deleteMany({
    where: { routeId: { in: [routeDireDawa.id, routeHarar.id, routeAddis.id] } },
  });

  const now = new Date();
  const tripTime1 = new Date(now.getTime() + 2 * 60 * 60 * 1000); // in 2 hours
  const tripTime2 = new Date(now.getTime() + 4 * 60 * 60 * 1000); // in 4 hours
  const tripTime3 = new Date(now.getTime() + 6 * 60 * 60 * 1000); // in 6 hours
  const tripTime4 = new Date(now.getTime() + 8 * 60 * 60 * 1000); // in 8 hours
  const tomorrowMorning = new Date(now);
  tomorrowMorning.setDate(tomorrowMorning.getDate() + 1);
  tomorrowMorning.setHours(6, 0, 0, 0);
  const tomorrowAfternoon = new Date(tomorrowMorning);
  tomorrowAfternoon.setHours(14, 0, 0, 0);
  const tomorrowEvening = new Date(tomorrowMorning);
  tomorrowEvening.setHours(18, 0, 0, 0);

  await prisma.trip.createMany({
    data: [
      // Dire Dawa routes
      {
        operatorId: studentShuttle.id,
        routeId: routeDireDawa.id,
        vehicleNumber: 'HU-BUS-04',
        vehicleType: 'Student Campus Coaster (30 Seats)',
        departureTime: tripTime1,
        arrivalTime: new Date(tripTime1.getTime() + 50 * 60 * 1000),
        totalSeats: 30,
        availableSeats: 26,
        priceMinor: BigInt(8000), // 80.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
      {
        operatorId: studentShuttle.id,
        routeId: routeDireDawa.id,
        vehicleNumber: 'HU-BUS-05',
        vehicleType: 'Student Campus Coaster (30 Seats)',
        departureTime: tripTime3,
        arrivalTime: new Date(tripTime3.getTime() + 50 * 60 * 1000),
        totalSeats: 30,
        availableSeats: 28,
        priceMinor: BigInt(8000), // 80.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
      {
        operatorId: studentShuttle.id,
        routeId: routeDireDawa.id,
        vehicleNumber: 'HU-BUS-06',
        vehicleType: 'Student Campus Coaster (30 Seats)',
        departureTime: tomorrowMorning,
        arrivalTime: new Date(tomorrowMorning.getTime() + 50 * 60 * 1000),
        totalSeats: 30,
        availableSeats: 25,
        priceMinor: BigInt(8000), // 80.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
      // Harar routes
      {
        operatorId: studentShuttle.id,
        routeId: routeHarar.id,
        vehicleNumber: 'HU-MINI-08',
        vehicleType: 'Campus HiAce Van (16 Seats)',
        departureTime: tripTime2,
        arrivalTime: new Date(tripTime2.getTime() + 30 * 60 * 1000),
        totalSeats: 16,
        availableSeats: 12,
        priceMinor: BigInt(5000), // 50.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
      {
        operatorId: studentShuttle.id,
        routeId: routeHarar.id,
        vehicleNumber: 'HU-MINI-09',
        vehicleType: 'Campus HiAce Van (16 Seats)',
        departureTime: tripTime4,
        arrivalTime: new Date(tripTime4.getTime() + 30 * 60 * 1000),
        totalSeats: 16,
        availableSeats: 14,
        priceMinor: BigInt(5000), // 50.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
      {
        operatorId: studentShuttle.id,
        routeId: routeHarar.id,
        vehicleNumber: 'HU-MINI-10',
        vehicleType: 'Campus HiAce Van (16 Seats)',
        departureTime: tomorrowAfternoon,
        arrivalTime: new Date(tomorrowAfternoon.getTime() + 30 * 60 * 1000),
        totalSeats: 16,
        availableSeats: 10,
        priceMinor: BigInt(5000), // 50.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
      // Addis routes
      {
        operatorId: selamBus.id,
        routeId: routeAddis.id,
        vehicleNumber: 'ET-SELAM-912',
        vehicleType: 'Luxury AC Coach (54 Seats)',
        departureTime: tomorrowMorning,
        arrivalTime: new Date(tomorrowMorning.getTime() + 9 * 60 * 60 * 1000),
        totalSeats: 54,
        availableSeats: 38,
        priceMinor: BigInt(95000), // 950.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
      {
        operatorId: selamBus.id,
        routeId: routeAddis.id,
        vehicleNumber: 'ET-SELAM-913',
        vehicleType: 'Luxury AC Coach (54 Seats)',
        departureTime: tomorrowEvening,
        arrivalTime: new Date(tomorrowEvening.getTime() + 9 * 60 * 60 * 1000),
        totalSeats: 54,
        availableSeats: 42,
        priceMinor: BigInt(95000), // 950.00 ETB
        currency: 'ETB',
        status: 'scheduled',
      },
    ],
  });

  // 7. Create Driver Profiles (Service 04 Extension)
  console.log('Seeding driver profiles...');

  // Create additional driver users
  const driverUser2 = await prisma.user.upsert({
    where: { email: 'driver2@campusflow.et' },
    update: { passwordHash: defaultPasswordHash },
    create: {
      email: 'driver2@campusflow.et',
      phone: '+251944556677',
      displayName: 'Kaleb Abraham',
      status: 'active',
      passwordHash: defaultPasswordHash,
      memberships: {
        create: {
          campusId: haramaya.id,
          role: CampusRole.driver,
        },
      },
    },
  });

  const driverUser3 = await prisma.user.upsert({
    where: { email: 'driver3@campusflow.et' },
    update: { passwordHash: defaultPasswordHash },
    create: {
      email: 'driver3@campusflow.et',
      phone: '+251955667788',
      displayName: 'Hanna Mekonnen',
      status: 'active',
      passwordHash: defaultPasswordHash,
      memberships: {
        create: {
          campusId: haramaya.id,
          role: CampusRole.driver,
        },
      },
    },
  });

  const driverUser4 = await prisma.user.upsert({
    where: { email: 'driver4@campusflow.et' },
    update: { passwordHash: defaultPasswordHash },
    create: {
      email: 'driver4@campusflow.et',
      phone: '+251966778899',
      displayName: 'Dawit Bekele',
      status: 'active',
      passwordHash: defaultPasswordHash,
      memberships: {
        create: {
          campusId: haramaya.id,
          role: CampusRole.driver,
        },
      },
    },
  });

  // Create driver profiles with different vehicle types
  const existingDriverCount = await prisma.driver.count({
    where: { userId: driverUser.id },
  });

  if (existingDriverCount === 0) {
    await prisma.driver.create({
      data: {
        userId: driverUser.id,
        vehicleType: 'sedan',
        vehiclePlate: 'AA-5678-CD',
        vehicleColor: 'White',
        licenseNumber: 'DL-9876543',
        licenseExpiry: new Date('2028-12-31'),
        status: 'verified',
        isVerified: true,
        rating: 4.8,
        totalTrips: 156,
        verifiedAt: new Date(),
      },
    });
    console.log('Driver profile created for Mulualem Tesfaye (sedan)');
  }

  const existingDriverCount2 = await prisma.driver.count({
    where: { userId: driverUser2.id },
  });

  if (existingDriverCount2 === 0) {
    await prisma.driver.create({
      data: {
        userId: driverUser2.id,
        vehicleType: 'suv',
        vehiclePlate: 'AA-1234-AB',
        vehicleColor: 'Black',
        licenseNumber: 'DL-1234567',
        licenseExpiry: new Date('2029-06-30'),
        status: 'verified',
        isVerified: true,
        rating: 4.6,
        totalTrips: 89,
        verifiedAt: new Date(),
      },
    });
    console.log('Driver profile created for Kaleb Abraham (suv)');
  }

  const existingDriverCount3 = await prisma.driver.count({
    where: { userId: driverUser3.id },
  });

  if (existingDriverCount3 === 0) {
    await prisma.driver.create({
      data: {
        userId: driverUser3.id,
        vehicleType: 'minivan',
        vehiclePlate: 'AA-9876-EF',
        vehicleColor: 'Silver',
        licenseNumber: 'DL-7654321',
        licenseExpiry: new Date('2028-03-15'),
        status: 'verified',
        isVerified: true,
        rating: 4.9,
        totalTrips: 234,
        verifiedAt: new Date(),
      },
    });
    console.log('Driver profile created for Hanna Mekonnen (minivan)');
  }

  const existingDriverCount4 = await prisma.driver.count({
    where: { userId: driverUser4.id },
  });

  if (existingDriverCount4 === 0) {
    await prisma.driver.create({
      data: {
        userId: driverUser4.id,
        vehicleType: 'taxi',
        vehiclePlate: 'AA-3456-GH',
        vehicleColor: 'Yellow',
        licenseNumber: 'DL-5432109',
        licenseExpiry: new Date('2027-09-20'),
        status: 'verified',
        isVerified: true,
        rating: 4.5,
        totalTrips: 67,
        verifiedAt: new Date(),
      },
    });
    console.log('Driver profile created for Dawit Bekele (taxi)');
  }

  // 8. Create Driver Trips (Ride-sharing)
  console.log('Seeding driver trips...');
  const driver1 = await prisma.driver.findUnique({
    where: { userId: driverUser.id },
  });
  const driver2 = await prisma.driver.findUnique({
    where: { userId: driverUser2.id },
  });
  const driver3 = await prisma.driver.findUnique({
    where: { userId: driverUser3.id },
  });
  const driver4 = await prisma.driver.findUnique({
    where: { userId: driverUser4.id },
  });

  // Delete old driver trips to ensure fresh data
  const allDriverIds = [driver1?.id, driver2?.id, driver3?.id, driver4?.id].filter(Boolean);
  if (allDriverIds.length > 0) {
    await prisma.driverTrip.deleteMany({
      where: { driverId: { in: allDriverIds as string[] } },
    });
  }

  if (driver1 && driver2 && driver3 && driver4) {
    const now = new Date();
    const driverTripTime1 = new Date(now.getTime() + 1 * 60 * 60 * 1000); // in 1 hour
    const driverTripTime2 = new Date(now.getTime() + 2 * 60 * 60 * 1000); // in 2 hours
    const driverTripTime3 = new Date(now.getTime() + 3 * 60 * 60 * 1000); // in 3 hours
    const driverTripTime4 = new Date(now.getTime() + 4 * 60 * 60 * 1000); // in 4 hours
    const driverTripTime5 = new Date(now.getTime() + 5 * 60 * 60 * 1000); // in 5 hours
    const driverTripTime6 = new Date(now.getTime() + 6 * 60 * 60 * 1000); // in 6 hours

    await prisma.driverTrip.createMany({
      data: [
        // Driver 1 (Sedan) - Dire Dawa trips
        {
          driverId: driver1.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime1,
          arrivalTime: new Date(driverTripTime1.getTime() + 45 * 60 * 1000),
          availableSeats: 3,
          priceMinor: BigInt(6000), // 60.00 ETB
          status: 'scheduled',
        },
        {
          driverId: driver1.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime4,
          arrivalTime: new Date(driverTripTime4.getTime() + 45 * 60 * 1000),
          availableSeats: 2,
          priceMinor: BigInt(6000), // 60.00 ETB
          status: 'scheduled',
        },
        // Driver 1 (Sedan) - Harar trip
        {
          driverId: driver1.id,
          routeId: routeHarar.id,
          origin: 'Haramaya Main Campus',
          destination: 'Harar',
          departureTime: driverTripTime2,
          arrivalTime: new Date(driverTripTime2.getTime() + 25 * 60 * 1000),
          availableSeats: 2,
          priceMinor: BigInt(4000), // 40.00 ETB
          status: 'scheduled',
        },
        // Driver 2 (SUV) - Dire Dawa trips
        {
          driverId: driver2.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime2,
          arrivalTime: new Date(driverTripTime2.getTime() + 40 * 60 * 1000),
          availableSeats: 4,
          priceMinor: BigInt(7500), // 75.00 ETB
          status: 'scheduled',
        },
        {
          driverId: driver2.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime5,
          arrivalTime: new Date(driverTripTime5.getTime() + 40 * 60 * 1000),
          availableSeats: 3,
          priceMinor: BigInt(7500), // 75.00 ETB
          status: 'scheduled',
        },
        // Driver 2 (SUV) - Harar trip
        {
          driverId: driver2.id,
          routeId: routeHarar.id,
          origin: 'Haramaya Main Campus',
          destination: 'Harar',
          departureTime: driverTripTime3,
          arrivalTime: new Date(driverTripTime3.getTime() + 22 * 60 * 1000),
          availableSeats: 4,
          priceMinor: BigInt(5500), // 55.00 ETB
          status: 'scheduled',
        },
        // Driver 3 (Minivan) - Dire Dawa trips
        {
          driverId: driver3.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime3,
          arrivalTime: new Date(driverTripTime3.getTime() + 42 * 60 * 1000),
          availableSeats: 6,
          priceMinor: BigInt(5000), // 50.00 ETB
          status: 'scheduled',
        },
        {
          driverId: driver3.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime6,
          arrivalTime: new Date(driverTripTime6.getTime() + 42 * 60 * 1000),
          availableSeats: 5,
          priceMinor: BigInt(5000), // 50.00 ETB
          status: 'scheduled',
        },
        // Driver 3 (Minivan) - Harar trips
        {
          driverId: driver3.id,
          routeId: routeHarar.id,
          origin: 'Haramaya Main Campus',
          destination: 'Harar',
          departureTime: driverTripTime1,
          arrivalTime: new Date(driverTripTime1.getTime() + 28 * 60 * 1000),
          availableSeats: 7,
          priceMinor: BigInt(3500), // 35.00 ETB
          status: 'scheduled',
        },
        {
          driverId: driver3.id,
          routeId: routeHarar.id,
          origin: 'Haramaya Main Campus',
          destination: 'Harar',
          departureTime: driverTripTime4,
          arrivalTime: new Date(driverTripTime4.getTime() + 28 * 60 * 1000),
          availableSeats: 6,
          priceMinor: BigInt(3500), // 35.00 ETB
          status: 'scheduled',
        },
        // Driver 4 (Taxi) - Dire Dawa trips
        {
          driverId: driver4.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime1,
          arrivalTime: new Date(driverTripTime1.getTime() + 50 * 60 * 1000),
          availableSeats: 3,
          priceMinor: BigInt(6500), // 65.00 ETB
          status: 'scheduled',
        },
        {
          driverId: driver4.id,
          routeId: routeDireDawa.id,
          origin: 'Haramaya Main Campus',
          destination: 'Dire Dawa',
          departureTime: driverTripTime5,
          arrivalTime: new Date(driverTripTime5.getTime() + 50 * 60 * 1000),
          availableSeats: 2,
          priceMinor: BigInt(6500), // 65.00 ETB
          status: 'scheduled',
        },
        // Driver 4 (Taxi) - Harar trip
        {
          driverId: driver4.id,
          routeId: routeHarar.id,
          origin: 'Haramaya Main Campus',
          destination: 'Harar',
          departureTime: driverTripTime3,
          arrivalTime: new Date(driverTripTime3.getTime() + 30 * 60 * 1000),
          availableSeats: 3,
          priceMinor: BigInt(4500), // 45.00 ETB
          status: 'scheduled',
        },
      ],
    });
    console.log('Driver trips created for all drivers (sedan, suv, minivan, taxi)');
  }

  // 9. Create Housing Listings (Service 05)
  console.log('Seeding Housing & Accommodation listings...');
  const existingHousingCount = await prisma.housingListing.count({
    where: { campusId: haramaya.id },
  });

  if (existingHousingCount === 0) {
    await prisma.housingListing.createMany({
      data: [
        {
          campusId: haramaya.id,
          landlordId: merchantUser.id,
          title: 'Furnished Student Room near Gate 2, Bate',
          description: 'Clean, quiet student room with study table, secure compound wall, and reliable water reservoir.',
          location: 'Bate Town, 5 min walk to Main Gate 2',
          propertyType: 'room',
          rentMinor: BigInt(250000), // 2,500.00 ETB / month
          currency: 'ETB',
          hasWater: true,
          hasElectricity: true,
          hasWifi: true,
          contactPhone: '+251911223344',
          isAvailable: true,
          imageUrl: '/uploads/housing/room-bate.jpg',
        },
        {
          campusId: haramaya.id,
          landlordId: merchantUser.id,
          title: '2-Bed Shared Student Apartment, Bate Center',
          description: 'Spacious apartment ideal for 2 university students. Independent electric meter and kitchen sink.',
          location: 'Bate Market Square',
          propertyType: 'apartment',
          rentMinor: BigInt(360000), // 3,600.00 ETB / month
          currency: 'ETB',
          hasWater: true,
          hasElectricity: true,
          hasWifi: false,
          contactPhone: '+251911223344',
          isAvailable: true,
          imageUrl: '/uploads/housing/apartment-bate.jpg',
        },
      ],
    });
  }

  // Backfill housing listing photos for databases seeded before imageUrl support
  await prisma.housingListing.updateMany({
    where: { campusId: haramaya.id, title: 'Furnished Student Room near Gate 2, Bate', imageUrl: null },
    data: { imageUrl: '/uploads/housing/room-bate.jpg' },
  });
  await prisma.housingListing.updateMany({
    where: { campusId: haramaya.id, title: '2-Bed Shared Student Apartment, Bate Center', imageUrl: null },
    data: { imageUrl: '/uploads/housing/apartment-bate.jpg' },
  });

  // 8. Create Campus Events (Service 06)
  console.log('Seeding Campus Events & Hackathons...');
  const existingEventsCount = await prisma.campusEvent.count({
    where: { campusId: haramaya.id },
  });

  if (existingEventsCount === 0) {
    const now = new Date();
    const nextFriday = new Date(now);
    nextFriday.setDate(nextFriday.getDate() + 5);
    nextFriday.setHours(14, 0, 0, 0);

    await prisma.campusEvent.createMany({
      data: [
        {
          campusId: haramaya.id,
          organizerId: adminUser.id,
          title: 'Haramaya University Annual Hackathon 2026',
          description: 'Build real-world software and hardware prototypes solving agricultural, healthcare, and educational challenges in Ethiopia. Prizes funded by tech alumni!',
          venue: 'Afras Hall, Main Campus',
          startsAt: nextFriday,
          endsAt: new Date(nextFriday.getTime() + 6 * 60 * 60 * 1000),
          category: 'Technology & Innovation',
          entryFeeMinor: BigInt(0), // Free
          currency: 'ETB',
          maxAttendees: 200,
        },
        {
          campusId: haramaya.id,
          organizerId: adminUser.id,
          title: 'Agricultural Biotechnology & Crop Science Symposium',
          description: 'Keynote lectures from senior Ethiopian research fellows on drought-tolerant crops and post-harvest preservation.',
          venue: 'Auditorium 1, College of Agriculture',
          startsAt: new Date(nextFriday.getTime() + 24 * 60 * 60 * 1000),
          category: 'Academic & Science',
          entryFeeMinor: BigInt(0),
          currency: 'ETB',
          maxAttendees: 150,
        },
      ],
    });
  }

  // 9. Create Learning Resources (Service 07)
  console.log('Seeding Academic Learning Resources...');
  const existingResourcesCount = await prisma.learningResource.count({
    where: { campusId: haramaya.id },
  });

  if (existingResourcesCount === 0) {
    await prisma.learningResource.createMany({
      data: [
        {
          campusId: haramaya.id,
          uploaderId: studentUser.id,
          title: 'Data Structures & Algorithms Complete Lecture Summary',
          description: 'Comprehensive handwritten & typed notes covering Binary Trees, Graph Traversal, Dynamic Programming, and Big-O notation.',
          department: 'Computer Science & Engineering',
          courseCode: 'COSC-2041',
          resourceType: 'lecture_note',
          fileUrl: '/uploads/resources/cosc2041-notes.pdf',
          downloadCount: 42,
          isApproved: true,
        },
        {
          campusId: haramaya.id,
          uploaderId: studentUser.id,
          title: 'Agro-Economics & Farming Systems Midterm 2025 Past Exam',
          description: 'Official 2025 midterm exam questions with detailed solution walk-throughs and marking scheme.',
          department: 'Agricultural Economics',
          courseCode: 'AGEC-1011',
          resourceType: 'past_exam',
          fileUrl: '/uploads/resources/agec1011-exam.pdf',
          downloadCount: 88,
          isApproved: true,
        },
      ],
    });
  }

  // 10. Seed Digital Student ID, Campus Pay Wallets & Cafeteria Passes
  console.log('Seeding Student Profile, Campus Pay Wallets, and Dining Passes...');

  // Student Profile
  const studentProfile = await prisma.studentProfile.upsert({
    where: {
      campusId_studentIdNumber: {
        campusId: haramaya.id,
        studentIdNumber: 'HU-8921',
      },
    },
    update: {},
    create: {
      userId: studentUser.id,
      campusId: haramaya.id,
      studentIdNumber: 'HU-8921',
      college: 'College of Computing and Informatics',
      department: 'Software Engineering',
      academicLevel: 'undergraduate',
      batchYear: 2023,
      emergencyPhone: '+251911223344',
      idCardStatus: 'active',
      expiresAt: new Date('2027-07-07T00:00:00Z'),
    },
  });
  console.log(`Student profile seeded: HU-8921 for ${studentUser.displayName}`);

  // Campus Treasury Wallet
  let treasuryWallet = await prisma.wallet.findFirst({
    where: { campusId: haramaya.id, walletType: 'campus_treasury' },
  });
  if (!treasuryWallet) {
    treasuryWallet = await prisma.wallet.create({
      data: {
        campusId: haramaya.id,
        walletType: 'campus_treasury',
        currency: 'ETB',
        balanceMinor: BigInt(499875000), // 4,998,750.00 ETB (after initial 1,250.00 ETB student allocation)
        status: 'active',
      },
    });
  }

  // Student Wallet
  let studentWallet = await prisma.wallet.findUnique({
    where: { userId: studentUser.id },
  });
  if (!studentWallet) {
    studentWallet = await prisma.wallet.create({
      data: {
        campusId: haramaya.id,
        userId: studentUser.id,
        walletType: 'student',
        currency: 'ETB',
        balanceMinor: BigInt(125000), // 1,250.00 ETB
        status: 'active',
      },
    });

    // Double-entry ledger transaction for initial student balance
    const topupTx = await prisma.walletTransaction.create({
      data: {
        campusId: haramaya.id,
        referenceNumber: 'TXN-202611-9482',
        category: 'topup_telebirr',
        state: 'succeeded',
        amountMinor: BigInt(125000),
        feeMinor: BigInt(0),
        currency: 'ETB',
        description: 'Telebirr Student Deposit',
        completedAt: new Date(),
        entries: {
          create: [
            {
              walletId: studentWallet.id,
              entryType: 'credit',
              amountMinor: BigInt(125000),
              currency: 'ETB',
              balanceAfter: BigInt(125000),
            },
            {
              walletId: treasuryWallet.id,
              entryType: 'debit',
              amountMinor: BigInt(125000),
              currency: 'ETB',
              balanceAfter: BigInt(499875000),
            },
          ],
        },
      },
    });
    console.log(`Student wallet seeded with double-entry tx: ${topupTx.referenceNumber}`);
  }

  // Merchant Wallet
  if (business) {
    let merchantWallet = await prisma.wallet.findUnique({
      where: { businessId: business.id },
    });
    if (!merchantWallet) {
      merchantWallet = await prisma.wallet.create({
        data: {
          campusId: haramaya.id,
          businessId: business.id,
          walletType: 'merchant',
          currency: 'ETB',
          balanceMinor: BigInt(785000), // 7,850.00 ETB
          status: 'active',
        },
      });
      console.log(`Merchant store wallet seeded for: ${business.name}`);
    }
  }

  // Cafeteria Meal Plan & Pass
  let mealPlan = await prisma.mealPlan.findFirst({
    where: { campusId: haramaya.id, name: 'Haramaya University Boarding Meal Plan' },
  });
  if (!mealPlan) {
    mealPlan = await prisma.mealPlan.create({
      data: {
        campusId: haramaya.id,
        name: 'Haramaya University Boarding Meal Plan',
        description: 'Official university-subsidized dining hall meal plan covering daily breakfast, lunch, and dinner.',
        priceMinor: null,
        billingDurationDays: 120,
        isActive: true,
      },
    });
  }

  const mealPass = await prisma.mealPass.upsert({
    where: { passCode: 'HU-DINING-PASS-NONFASTING-2026' },
    update: {},
    create: {
      studentProfileId: studentProfile.id,
      mealPlanId: mealPlan.id,
      dietaryPreference: 'non_fasting',
      passCode: 'HU-DINING-PASS-NONFASTING-2026',
      validFrom: new Date(),
      validUntil: new Date(Date.now() + 180 * 24 * 60 * 60 * 1000),
      isActive: true,
    },
  });
  console.log(`Meal pass seeded: ${mealPass.passCode}`);

  // Sample meal scan log for today
  const existingScan = await prisma.mealScanLog.findFirst({
    where: { mealPassId: mealPass.id, mealPeriod: 'breakfast' },
  });
  if (!existingScan) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    await prisma.mealScanLog.create({
      data: {
        mealPassId: mealPass.id,
        scannedById: adminUser.id,
        mealPeriod: 'breakfast',
        scannedDate: today,
        diningHall: 'Main Campus Dining Hall 02',
      },
    });
    console.log('Sample breakfast meal scan recorded at Dining Hall 02');
  }

  console.log('Database seed completed successfully! 🚀');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
