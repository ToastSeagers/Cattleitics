/**
 * Cattleitics - Demo Data and Initialization Script (mockData.js)
 * All names, suppliers, prices and locations below are fictional demo data.
 * Pre-populates an empty local or browser-only database with a small example herd,
 * paddocks, and farm tasks.
 */

// Fictional paddock polygons (near latitude 0, longitude 0), not a real farm.
const MOCK_PADDOCKS = [
    {
        "id": "house_paddock",
        "name": "House Paddock",
        "size": "5ha",
        "type": "Sweetveld",
        "category": "Homestead",
        "description": "Close to the homestead, ideal for maternity and young calves.",
        "coordinates": [
            [
                -28.5980,
                27.2010
            ],
            [
                -28.5980,
                27.2030
            ],
            [
                -28.5990,
                27.2030
            ],
            [
                -28.5990,
                27.2010
            ]
        ]
    },
    {
        "id": "river_field",
        "name": "River Field",
        "size": "12ha",
        "type": "Sourveld/Sweetveld mix",
        "category": "Riverine",
        "description": "Grass near the stream with good water access.",
        "coordinates": [
            [
                -28.5990,
                27.2010
            ],
            [
                -28.5990,
                27.2030
            ],
            [
                -28.6005,
                27.2030
            ],
            [
                -28.6005,
                27.2010
            ]
        ]
    },
    {
        "id": "ridge_pasture",
        "name": "Ridge Pasture",
        "size": "18ha",
        "type": "Rocky sweetveld",
        "category": "Ridge",
        "description": "Higher ground with good drainage, used for general grazing.",
        "coordinates": [
            [
                -28.5970,
                27.2030
            ],
            [
                -28.5970,
                27.2055
            ],
            [
                -28.5995,
                27.2055
            ],
            [
                -28.5995,
                27.2030
            ]
        ]
    },
    {
        "id": "slope_paddock",
        "name": "Slope Paddock",
        "size": "8ha",
        "type": "Wooded grass pasture",
        "category": "Wooded",
        "description": "Shaded areas, useful during hot summer afternoons.",
        "coordinates": [
            [
                -28.5995,
                27.2030
            ],
            [
                -28.5995,
                27.2055
            ],
            [
                -28.6015,
                27.2055
            ],
            [
                -28.6015,
                27.2030
            ]
        ]
    }
];

const MOCK_CATTLE = [
    {
        "tagId": "DM001",
        "name": "Duke",
        "breed": "Bonsmara",
        "gender": "Bull",
        "dob": "2021-04-12",
        "status": "Active",
        "pregnant": false,
        "expectedCalvingDate": null,
        "inseminationMethod": null,
        "dam": "",
        "sire": "",
        "pasture": "ridge_pasture",
        "purchasePrice": 42000,
        "purchaseDate": "2023-05-10",
        "supplier": "Riverbend Stud",
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/bonsmara_bull.png",
        "history": [
            {
                "id": 101,
                "date": "2023-05-10",
                "type": "Financial",
                "description": "Purchased from Riverbend Stud for breeding stock.",
                "performer": "Sam (Farm Manager)"
            },
            {
                "id": 102,
                "date": "2023-06-01",
                "type": "Health",
                "description": "Tick dip and lumpy skin disease vaccination.",
                "performer": "Dr. Naidoo (Vet)"
            },
            {
                "id": 103,
                "date": "2025-05-02",
                "type": "Health",
                "description": "Annual fertility check completed. Rated excellent.",
                "performer": "Dr. Naidoo (Vet)"
            }
        ]
    },
    {
        "tagId": "DM002",
        "name": "Thandi",
        "breed": "Nguni",
        "gender": "Cow",
        "dob": "2020-09-08",
        "status": "Active",
        "pregnant": true,
        "expectedCalvingDate": "2027-02-15",
        "inseminationMethod": "Bull (Duke)",
        "dam": "",
        "sire": "",
        "pasture": "house_paddock",
        "purchasePrice": 15000,
        "purchaseDate": "2022-11-20",
        "supplier": "Hillcrest Livestock Auctions",
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/nguni_cow.png",
        "history": [
            {
                "id": 201,
                "date": "2022-11-20",
                "type": "Financial",
                "description": "Purchased at the Hillcrest auction.",
                "performer": "Sam (Farm Manager)"
            },
            {
                "id": 202,
                "date": "2023-11-04",
                "type": "Pregnancy",
                "description": "Gave birth to a healthy heifer calf (DM006).",
                "performer": "Sam (Farm Manager)"
            },
            {
                "id": 203,
                "date": "2026-09-10",
                "type": "Pregnancy",
                "description": "Confirmed pregnant via palpation.",
                "performer": "Dr. Naidoo (Vet)"
            }
        ]
    },
    {
        "tagId": "DM003",
        "name": "Bella",
        "breed": "Brahman",
        "gender": "Cow",
        "dob": "2019-02-15",
        "status": "Active",
        "pregnant": false,
        "expectedCalvingDate": null,
        "inseminationMethod": null,
        "dam": "",
        "sire": "",
        "pasture": "river_field",
        "purchasePrice": 18000,
        "purchaseDate": "2021-08-15",
        "supplier": "Acacia Brahman Breeders",
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/brahman_cow.png",
        "history": [
            {
                "id": 301,
                "date": "2021-08-15",
                "type": "Financial",
                "description": "Purchased from Acacia Brahman Breeders.",
                "performer": "Sam (Farm Manager)"
            },
            {
                "id": 302,
                "date": "2025-12-12",
                "type": "Health",
                "description": "Deworming and Multimin injection.",
                "performer": "Sam (Farm Manager)"
            }
        ]
    },
    {
        "tagId": "DM004",
        "name": "Lindiwe",
        "breed": "Nguni",
        "gender": "Cow",
        "dob": "2021-01-20",
        "status": "Active",
        "pregnant": true,
        "expectedCalvingDate": "2027-01-25",
        "inseminationMethod": "Bull (Duke)",
        "dam": "",
        "sire": "",
        "pasture": "river_field",
        "purchasePrice": 14500,
        "purchaseDate": "2023-02-05",
        "supplier": "Hillcrest Livestock Auctions",
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/nguni_cow.png",
        "history": [
            {
                "id": 401,
                "date": "2023-02-05",
                "type": "Financial",
                "description": "Purchased at the Hillcrest auction.",
                "performer": "Sam (Farm Manager)"
            },
            {
                "id": 402,
                "date": "2026-10-05",
                "type": "Pregnancy",
                "description": "Confirmed pregnant via palpation.",
                "performer": "Dr. Naidoo (Vet)"
            }
        ]
    },
    {
        "tagId": "DM005",
        "name": "Rooibos",
        "breed": "Nguni",
        "gender": "Steer",
        "dob": "2025-01-10",
        "status": "Active",
        "pregnant": false,
        "expectedCalvingDate": null,
        "inseminationMethod": null,
        "dam": "DM002",
        "sire": "DM001",
        "pasture": "slope_paddock",
        "purchasePrice": 0,
        "purchaseDate": null,
        "supplier": null,
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/nguni_cow.png",
        "history": [
            {
                "id": 501,
                "date": "2025-01-10",
                "type": "Pregnancy",
                "description": "Born on the farm, healthy bull calf, later castrated.",
                "performer": "Sam (Farm Manager)"
            },
            {
                "id": 502,
                "date": "2026-03-01",
                "type": "Move",
                "description": "Moved from House Paddock to Slope Paddock after weaning.",
                "performer": "Sam (Farm Manager)"
            }
        ]
    },
    {
        "tagId": "DM006",
        "name": "Zola",
        "breed": "Nguni",
        "gender": "Heifer",
        "dob": "2023-11-04",
        "status": "Active",
        "pregnant": false,
        "expectedCalvingDate": null,
        "inseminationMethod": null,
        "dam": "DM002",
        "sire": "DM001",
        "pasture": "house_paddock",
        "purchasePrice": 0,
        "purchaseDate": null,
        "supplier": null,
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/nguni_cow.png",
        "history": [
            {
                "id": 601,
                "date": "2023-11-04",
                "type": "Pregnancy",
                "description": "Born on the farm, healthy heifer calf.",
                "performer": "Sam (Farm Manager)"
            },
            {
                "id": 602,
                "date": "2026-05-10",
                "type": "Health",
                "description": "Brucellosis vaccination completed.",
                "performer": "Dr. Naidoo (Vet)"
            }
        ]
    },
    {
        "tagId": "DM007",
        "name": "Brandy",
        "breed": "Brahman",
        "gender": "Heifer",
        "dob": "2024-03-18",
        "status": "Active",
        "pregnant": false,
        "expectedCalvingDate": null,
        "inseminationMethod": null,
        "dam": "DM003",
        "sire": "DM001",
        "pasture": "slope_paddock",
        "purchasePrice": 0,
        "purchaseDate": null,
        "supplier": null,
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/brahman_cow.png",
        "history": [
            {
                "id": 701,
                "date": "2024-03-18",
                "type": "Pregnancy",
                "description": "Born on the farm, heifer calf.",
                "performer": "Sam (Farm Manager)"
            }
        ]
    },
    {
        "tagId": "DM008",
        "name": "Pippa",
        "breed": "Bonsmara",
        "gender": "Heifer",
        "dob": "2025-02-14",
        "status": "Active",
        "pregnant": false,
        "expectedCalvingDate": null,
        "inseminationMethod": null,
        "dam": "",
        "sire": "DM001",
        "pasture": "slope_paddock",
        "purchasePrice": 11000,
        "purchaseDate": "2025-10-15",
        "supplier": "Hillcrest Livestock Auctions",
        "salePrice": null,
        "saleDate": null,
        "buyer": null,
        "image": "assets/images/bonsmara_bull.png",
        "history": [
            {
                "id": 801,
                "date": "2025-10-15",
                "type": "Financial",
                "description": "Purchased as a replacement heifer at the weaner sale.",
                "performer": "Sam (Farm Manager)"
            }
        ]
    }
];

const MOCK_TASKS = [
    {
        "title": "Lumpy Skin Disease (LSD) Vaccinations",
        "description": "Annual preventative vaccination for the whole active herd.",
        "dueDate": "2027-01-15",
        "status": "Pending",
        "category": "Vaccination",
        "targetCattle": "All Active"
    },
    {
        "title": "Tick-Dipping Rotation",
        "description": "Dip the herd in the spray race to prevent tick-borne diseases.",
        "dueDate": "2026-12-20",
        "status": "Urgent",
        "category": "Treatment",
        "targetCattle": "All Active"
    },
    {
        "title": "Thandi Pre-Calving Check",
        "description": "Bring Thandi (DM002) close to the House Paddock to monitor body condition before calving.",
        "dueDate": "2027-01-30",
        "status": "Pending",
        "category": "Pregnancy",
        "targetCattle": "DM002"
    },
    {
        "title": "Winter Feed Lick Setup",
        "description": "Put out protein lick blocks in the Ridge Pasture to supplement dry winter grazing.",
        "dueDate": "2027-05-10",
        "status": "Pending",
        "category": "Nutrition",
        "targetCattle": "All in Ridge Pasture"
    }
];

/**
 * Initialize Database with demo data if it's empty.
 * In Supabase cloud mode, new users start with a clean slate.
 * Demo data is only seeded for local server or browser-only modes.
 */
async function initializeDatabaseIfEmpty(dbInstance) {
    // Don't seed demo data for cloud users - they start fresh
    if (dbInstance.mode === 'supabase') {
        console.log("Cloud mode: user starts with their own data (no demo seeding).");
        return;
    }

    const cattle = await dbInstance.getAllCattle();
    const tasks = await dbInstance.getAllTasks();

    if (cattle.length === 0) {
        console.log("Database empty. Populating with demo cattle data...");
        await dbInstance.bulkSaveCattle(MOCK_CATTLE);
    }

    if (tasks.length === 0) {
        console.log("Populating with demo farm tasks...");
        for (const task of MOCK_TASKS) {
            await dbInstance.saveTask(task);
        }
    }

    // Initialize default farm name and pastures in settings
    const farmName = await dbInstance.getSetting('farm_name');
    if (!farmName) {
        await dbInstance.saveSetting('farm_name', 'Demo Farm');
    }

    // Demo paddocks are added once. After that, deleting them all keeps them gone.
    // 'paddocks_cleared' is the flag older versions used for the same purpose.
    const alreadySeeded = await dbInstance.getSetting('paddocks_seeded');
    if (!alreadySeeded) {
        const legacyCleared = await dbInstance.getSetting('paddocks_cleared');
        const paddocks = await dbInstance.getAllPaddocks();
        if (!legacyCleared && (!paddocks || paddocks.length === 0)) {
            await dbInstance.savePaddocks(MOCK_PADDOCKS);
        }
        await dbInstance.saveSetting('paddocks_seeded', true);
    }
}
