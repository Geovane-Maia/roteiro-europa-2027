// Dados extraídos de https://web.triplly.com/u/beatriz_rabelos
const TRIPS_DATA = [
  {
    "id": "1d4b90a3-435e-482e-ac9d-0b2b9c228e5a",
    "title": "Paris",
    "startDate": "2027-02-27",
    "endDate": "2027-03-02",
    "cover": "https://ncrqvmuwdkyqgfvcsvdo.supabase.co/storage/v1/object/public/travel-covers/destinations/paris/5a99614e-a17a-4b63-b637-0961bb0e4500.jpg",
    "days": [
      {
        "id": "051c58c3-4d77-4c64-a76d-e5c546f2652e",
        "date": "2027-02-27",
        "stops": [
          {
            "id": "ed7e36b7-02a0-40de-9d91-ca7cf577035b",
            "title": "71 Rue Saint-Honoré",
            "time": "18:30",
            "category": "hotel",
            "address": "Paris, Île-de-France, França",
            "lat": 48.8610985,
            "lng": 2.3442634,
            "note": ""
          },
          {
            "id": "49470322-2f88-4569-85ef-9b929e6c6023",
            "title": "Carrefour ou monoprix",
            "time": "",
            "category": "restaurant",
            "address": "",
            "lat": null,
            "lng": null,
            "note": ""
          },
          {
            "id": "a29fe5f7-0bde-499b-88e8-5f2b3daa4f4b",
            "title": "Louvre",
            "time": "20:00",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8610142,
            "lng": 2.335854,
            "note": ""
          }
        ]
      },
      {
        "id": "fdab0349-37a3-4526-a42a-acc5441dc21d",
        "date": "2027-02-28",
        "stops": [
          {
            "id": "e824810f-5624-45e8-86c6-2c84882f2266",
            "title": "Walid Souvenirs",
            "time": "10:00",
            "category": "shopping",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8832539,
            "lng": 2.3438403,
            "note": ""
          },
          {
            "id": "c3ca3f12-2c59-4b10-b87e-5ffb65a66088",
            "title": "Basílica de Sacré-Coeur",
            "time": "",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8866342,
            "lng": 2.3430482,
            "note": ""
          },
          {
            "id": "9f4ea3bd-0a2c-4dc2-b3b3-53390c99b07c",
            "title": "Place Du Tertre",
            "time": "",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8864512,
            "lng": 2.3407756,
            "note": ""
          },
          {
            "id": "05d10d86-4af4-46d0-8f93-a19276639c93",
            "title": "La Maison Rose",
            "time": "",
            "category": "restaurant",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8879579,
            "lng": 2.339648,
            "note": ""
          },
          {
            "id": "d580af58-8e20-4c34-9343-534545802d80",
            "title": "Buste de Dalida",
            "time": "",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.88854,
            "lng": 2.338086,
            "note": ""
          },
          {
            "id": "36667d62-1997-4c28-b416-40a46df6afc8",
            "title": "Wall of Love",
            "time": "",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8847092,
            "lng": 2.3385966,
            "note": ""
          },
          {
            "id": "908ce7bd-553c-49d9-9ee8-31a7e3ea1ec0",
            "title": "Fric Frac",
            "time": "",
            "category": "restaurant",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8838201,
            "lng": 2.3416362,
            "note": ""
          },
          {
            "id": "e08009a4-55a7-4693-833f-9716fbdf600b",
            "title": "74 Rue de Rivoli",
            "time": "",
            "category": "shopping",
            "address": "Paris, Île-de-France, França",
            "lat": 48.8576786,
            "lng": 2.3513552,
            "note": ""
          },
          {
            "id": "3ece4361-1c91-407c-a19e-ec42894bfd36",
            "title": "Catedral de Notre-Dame de Paris",
            "time": "14:00",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8529724,
            "lng": 2.350004,
            "note": ""
          },
          {
            "id": "5d9ef6bf-b0e8-4a75-8857-bea461bf2e1b",
            "title": "Panteão",
            "time": "",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8461875,
            "lng": 2.34615,
            "note": ""
          },
          {
            "id": "f3e12d7c-6efb-40c6-8f8e-ca2cad2b0a1c",
            "title": "Boulangerie Moderne",
            "time": "",
            "category": "shopping",
            "address": "Paris, Île-de-France, France",
            "lat": 48.845529,
            "lng": 2.3442314,
            "note": ""
          },
          {
            "id": "57078514-e75a-4682-8a14-f6005e144d23",
            "title": "9 Rue Victor Cousin",
            "time": "",
            "category": "restaurant",
            "address": "Paris, Île-de-France, França",
            "lat": 48.8476384,
            "lng": 2.3424016,
            "note": ""
          },
          {
            "id": "f0020439-8ff4-4c8e-8e6c-c296019909e5",
            "title": "Jardim Do Luxemburgo",
            "time": "",
            "category": "other",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8468835,
            "lng": 2.3363328,
            "note": ""
          },
          {
            "id": "6ff55774-5648-4ea0-a05e-ee2da6f8d5e8",
            "title": "Galeries Lafayette",
            "time": "18:00",
            "category": "shopping",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8736115,
            "lng": 2.3323407,
            "note": ""
          },
          {
            "id": "8f0817d0-59d2-4916-bd68-dc60011eeabc",
            "title": "Mangez Et Cassez-vous",
            "time": "",
            "category": "restaurant",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8741573,
            "lng": 2.3352314,
            "note": ""
          }
        ]
      },
      {
        "id": "81e04a01-66f6-4305-bb71-29565488029b",
        "date": "2027-03-01",
        "stops": [
          {
            "id": "c78bba35-de45-47d7-b114-42c83c019962",
            "title": "Créteil Soleil",
            "time": "",
            "category": "shopping",
            "address": "Créteil, Île-de-France, France",
            "lat": 48.7798832,
            "lng": 2.4564823,
            "note": ""
          },
          {
            "id": "bd0bfe3d-1cd6-4b32-ba1e-9f2717592e69",
            "title": "Louvre",
            "time": "13:00",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8610142,
            "lng": 2.335854,
            "note": ""
          },
          {
            "id": "78493895-9490-46b3-a9ba-3701fc88aba5",
            "title": "Jardim Das Tulherias",
            "time": "",
            "category": "other",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8636702,
            "lng": 2.3270202,
            "note": ""
          },
          {
            "id": "fa950e64-433d-49e5-9c4d-7245efd4db90",
            "title": "Champs Élysées",
            "time": "",
            "category": "other",
            "address": "Paris, Île-de-France, França",
            "lat": 48.8688072,
            "lng": 2.3099908,
            "note": ""
          },
          {
            "id": "bff044b4-ecaa-4c7e-96cd-4f29e9c0ab91",
            "title": "Cantinetta Ventura • Saint Honoré",
            "time": "",
            "category": "restaurant",
            "address": "Paris, Île-de-France, France",
            "lat": 48.873523,
            "lng": 2.3098468,
            "note": ""
          },
          {
            "id": "1218c499-aa9c-4a84-ad77-d813e8586b23",
            "title": "Arco del triunfo",
            "time": "15:00",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.866229,
            "lng": 2.307796,
            "note": ""
          },
          {
            "id": "a033f3d8-4a98-4c34-be84-a4f0753d74c3",
            "title": "Place du Trocadéro",
            "time": "",
            "category": "landmark",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8623569,
            "lng": 2.288128,
            "note": ""
          },
          {
            "id": "78a0ccf1-e2fe-4be5-be81-1fd9f35708b7",
            "title": "Rue de l'Université",
            "time": "17:00",
            "category": "landmark",
            "address": "209–221 Rue de l'Université, Paris, Île-de-France, França",
            "lat": 48.8599298596823,
            "lng": 2.29679282540564,
            "note": ""
          },
          {
            "id": "53b22dd7-8166-4e81-b7ef-81e6007ded66",
            "title": "OH ! MA MIE Café",
            "time": "",
            "category": "restaurant",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8536297,
            "lng": 2.2942009,
            "note": ""
          }
        ]
      },
      {
        "id": "0b7ee022-de3b-44e3-a57e-f0ea30ddad11",
        "date": "2027-03-02",
        "stops": [
          {
            "id": "a242f4b7-1c40-4022-8d6c-39735eb436a3",
            "title": "Gare de Lyon",
            "time": "09:00",
            "category": "transport",
            "address": "Paris, Île-de-France, France",
            "lat": 48.8446001,
            "lng": 2.3737772,
            "note": ""
          }
        ]
      }
    ]
  },
  {
    "id": "87a74aa1-66a7-46ed-aaf8-cf38f51a3d9c",
    "title": "Interlaken",
    "startDate": "2027-03-02",
    "endDate": "2027-03-05",
    "cover": "https://images.unsplash.com/photo-1605369512616-d19175d49162?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w4NjAyNjF8MHwxfHNlYXJjaHwxfHxJbnRlcmxha2VuJTIwY2l0eXxlbnwxfDB8fHwxNzc5MDU5NzY2fDA&ixlib=rb-4.1.0&q=80&w=1080",
    "days": [
      {
        "id": "5176f074-04b4-4192-8fd6-cc3ba44441ce",
        "date": "2027-03-02",
        "stops": [
          {
            "id": "2f5b6235-6617-4d35-b23d-344d2a606716",
            "title": "Hotel Derby",
            "time": "",
            "category": "hotel",
            "address": "Interlaken, BE, Suisse",
            "lat": 46.6830902,
            "lng": 7.8592012,
            "note": ""
          },
          {
            "id": "8e90419e-d2b9-45ec-b187-c0258944c38c",
            "title": "COOP - mercado",
            "time": "",
            "category": "restaurant",
            "address": "",
            "lat": null,
            "lng": null,
            "note": ""
          },
          {
            "id": "72bad0f3-0695-43d5-8757-a9236bb50f29",
            "title": "Höhematte",
            "time": "",
            "category": "park",
            "address": "Interlaken, BE, Suisse",
            "lat": 46.6861773,
            "lng": 7.859974,
            "note": ""
          }
        ]
      },
      {
        "id": "22da634c-a4ca-475a-b6f2-23f70b5e6a49",
        "date": "2027-03-03",
        "stops": [
          {
            "id": "b34084b3-6a1f-43e5-a95e-e8516b3cac00",
            "title": "Nature Park Blausee",
            "time": "",
            "category": "park",
            "address": "Blausee-Mitholz, BE, Suisse",
            "lat": 46.5338028,
            "lng": 7.6669213,
            "note": ""
          },
          {
            "id": "7b4e2315-a84c-4cc0-921a-9caa90a87367",
            "title": "Lauterbrunnen",
            "time": "",
            "category": "other",
            "address": "Lauterbrunnen, BE, Suíça",
            "lat": 46.5929573,
            "lng": 7.9074904,
            "note": ""
          },
          {
            "id": "87d49968-c0eb-4d6e-9885-6a252b43f12e",
            "title": "Staubbachfall Viewpoint",
            "time": "",
            "category": "other",
            "address": "Lauterbrunnen, BE, Suisse",
            "lat": 46.59486,
            "lng": 7.908358,
            "note": ""
          },
          {
            "id": "48497460-476e-4a5b-90d9-9c1bf8705402",
            "title": "Iseltwald Village",
            "time": "",
            "category": "landmark",
            "address": "Iseltwald, BE, Suisse",
            "lat": 46.711665,
            "lng": 7.964157,
            "note": ""
          }
        ]
      },
      {
        "id": "967fb378-a3bb-49ee-937f-1828ec2d8e20",
        "date": "2027-03-04",
        "stops": [
          {
            "id": "3b2b666c-eccd-4049-849c-66b79347486e",
            "title": "Grindelwald",
            "time": "",
            "category": "other",
            "address": "Grindelwald, BE, Suíça",
            "lat": 46.625219,
            "lng": 8.0310884,
            "note": ""
          },
          {
            "id": "37a068ef-3b0e-41f9-ac94-cc84d32a27c0",
            "title": "First Cliff Walk",
            "time": "",
            "category": "landmark",
            "address": "Grindelwald, BE, Suisse",
            "lat": 46.660356,
            "lng": 8.0534855,
            "note": ""
          },
          {
            "id": "c5ab0f18-d92c-40dd-a753-acb51e14bba7",
            "title": "Jungfraujoch",
            "time": "",
            "category": "other",
            "address": "Jungfraujoch, VS, Suíça",
            "lat": 46.5474224,
            "lng": 7.9833477,
            "note": ""
          },
          {
            "id": "30569af0-691c-4ae5-94f2-207cf806e9e9",
            "title": "Mürren",
            "time": "",
            "category": "other",
            "address": "Mürren, BE, Suisse",
            "lat": 46.559429,
            "lng": 7.892128,
            "note": ""
          },
          {
            "id": "d00d5277-a623-4662-af7f-f8e9927d9bcd",
            "title": "Allmendhubel",
            "time": "",
            "category": "other",
            "address": "Mürren, BE, Suisse",
            "lat": 46.5638177,
            "lng": 7.8889046,
            "note": ""
          }
        ]
      },
      {
        "id": "ccf8fb6b-03a4-4942-b9ea-18114fb817c6",
        "date": "2027-03-05",
        "stops": [
          {
            "id": "d0275234-eb4f-418a-ba83-cb417cf16270",
            "title": "Interlaken West",
            "time": "05:45",
            "category": "transport",
            "address": "Interlaken West, Interlaken, BE, Suíça",
            "lat": 46.6816686064483,
            "lng": 7.85113523346798,
            "note": ""
          }
        ]
      }
    ]
  },
  {
    "id": "b955987e-9f1e-451b-9dcb-3a86816719a2",
    "title": "Florença",
    "startDate": "2027-03-05",
    "endDate": "2027-03-08",
    "cover": "https://images.unsplash.com/photo-1656446297319-22af3a2cb53c?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w4NjAyNjF8MHwxfHNlYXJjaHwxfHxGbG9yZW4lQzMlQTdhJTIwY2l0eXxlbnwxfDB8fHwxNzc1OTM2NDkyfDA&ixlib=rb-4.1.0&q=80&w=1080",
    "days": [
      {
        "id": "b97f080c-d304-40e4-b643-aecba24aedcd",
        "date": "2027-03-05",
        "stops": [
          {
            "id": "59381895-0660-4271-828d-b3de2ac11e21",
            "title": "Hotel St James",
            "time": "",
            "category": "hotel",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.7796967,
            "lng": 11.2547368,
            "note": ""
          },
          {
            "id": "d887640f-86f8-4a1b-ac23-5dff73e1b1d6",
            "title": "Mercado Carrefour",
            "time": "",
            "category": "restaurant",
            "address": "",
            "lat": null,
            "lng": null,
            "note": ""
          },
          {
            "id": "f371381d-c204-49c0-8584-2e5c85d5c45e",
            "title": "Piazza della Signoria",
            "time": "18:00",
            "category": "other",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.76968,
            "lng": 11.255877,
            "note": ""
          },
          {
            "id": "57cd9a1c-b641-46f3-a86d-e616bca14974",
            "title": "Trattoria Anita",
            "time": "",
            "category": "restaurant",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.7686923,
            "lng": 11.2580518,
            "note": ""
          }
        ]
      },
      {
        "id": "455bf7d9-63d9-4678-b298-35028ca22608",
        "date": "2027-03-06",
        "stops": [
          {
            "id": "d5adce72-3f9c-496b-94cb-ea098022cd48",
            "title": "Piazzale Michelangelo",
            "time": "09:00",
            "category": "other",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.762819,
            "lng": 11.2650311,
            "note": ""
          },
          {
            "id": "a6ffd8eb-c1fa-45fb-8538-fcdff4d2b2d9",
            "title": "Basílica de Santa Maria del Fiore",
            "time": "10:00",
            "category": "other",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.7731275,
            "lng": 11.2569577,
            "note": ""
          },
          {
            "id": "951ac67b-016d-4822-8d89-a99bc954d9e8",
            "title": "La Strega Nocciola",
            "time": "",
            "category": "restaurant",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.7739477,
            "lng": 11.2564298,
            "note": ""
          },
          {
            "id": "c89f42eb-ea7b-4a41-b6bb-fca0792fbcbe",
            "title": "Piazza Santa Maria Novella",
            "time": "11:00",
            "category": "other",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.7736248,
            "lng": 11.2496828,
            "note": ""
          },
          {
            "id": "b0282548-fa60-43b2-ac97-2c2a201f4dd7",
            "title": "Pasta Fresca Morioni",
            "time": "",
            "category": "other",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.7734018,
            "lng": 11.2476196,
            "note": ""
          },
          {
            "id": "8110b748-bba8-4957-9e64-76e5b9851264",
            "title": "Primark",
            "time": "14:00",
            "category": "shopping",
            "address": "Campi Bisenzio, Toscana, Italia",
            "lat": 43.8458404,
            "lng": 11.1428833,
            "note": ""
          },
          {
            "id": "382c71ea-30d9-4d72-a617-29b126737604",
            "title": "L'Antica Pizzeria da Michele",
            "time": "",
            "category": "restaurant",
            "address": "Firenze, Toscana, Italia",
            "lat": 43.7766959,
            "lng": 11.2542771,
            "note": ""
          }
        ]
      },
      {
        "id": "920a1975-ccd8-46cd-ae24-46423bb59764",
        "date": "2027-03-07",
        "stops": [
          {
            "id": "0a44a794-94a4-4ba4-b8bb-788bb7519b45",
            "title": "Siena",
            "time": "",
            "category": "transport",
            "address": "Siena, Toscana, Italia",
            "lat": 43.3320565,
            "lng": 11.3229653,
            "note": ""
          },
          {
            "id": "6d09b896-6c60-466a-afa8-abe0c2de5d7f",
            "title": "Piazza del Campo",
            "time": "11:00",
            "category": "other",
            "address": "Siena, Toscana, Italia",
            "lat": 43.318502,
            "lng": 11.3315199,
            "note": ""
          },
          {
            "id": "f8210753-0c91-4ce0-a5bb-4c0d109e7dc9",
            "title": "Tuscany Food Experience Temporary",
            "time": "12:00",
            "category": "restaurant",
            "address": "Siena, Toscana, Italia",
            "lat": 43.3179945,
            "lng": 11.3330268,
            "note": ""
          },
          {
            "id": "2da23654-ca41-486e-8719-a8ca9f794df4",
            "title": "Catedral de Siena",
            "time": "13:30",
            "category": "other",
            "address": "Siena, Toscana, Italia",
            "lat": 43.3176767,
            "lng": 11.3289535,
            "note": ""
          },
          {
            "id": "b5c6db0f-0818-4e6a-8efd-1fe031f2797c",
            "title": "Retorno Florença",
            "time": "17:18",
            "category": "other",
            "address": "",
            "lat": null,
            "lng": null,
            "note": ""
          }
        ]
      },
      {
        "id": "9021df08-a87d-434c-9714-cccc1029d12f",
        "date": "2027-03-08",
        "stops": [
          {
            "id": "0ab2d293-40d1-4ce3-be75-93bdf550780f",
            "title": "Piazza di Santa Maria Novella",
            "time": "11:40",
            "category": "other",
            "address": "Florença, Toscana, Itália",
            "lat": 43.7763858652969,
            "lng": 11.2478276603618,
            "note": ""
          }
        ]
      }
    ]
  },
  {
    "id": "cd0cb2bb-1155-42fd-b233-de8856bfbffe",
    "title": "Roma",
    "startDate": "2027-03-08",
    "endDate": "2027-03-12",
    "cover": "https://ncrqvmuwdkyqgfvcsvdo.supabase.co/storage/v1/object/public/destinations/thomas-bormans-O4Fi5Ca2P8I-unsplash.jpg",
    "days": [
      {
        "id": "c6bfe0dc-4302-4f9d-a6d0-7bb9228d1ac0",
        "date": "2027-03-08",
        "stops": [
          {
            "id": "27667882-2232-4eb8-a9a9-9f9c27319f8d",
            "title": "Hotel Medici",
            "time": "",
            "category": "hotel",
            "address": "Roma, Lazio, Italia",
            "lat": 41.9075628,
            "lng": 12.4977076,
            "note": ""
          },
          {
            "id": "645f73a3-d1c7-47fb-bb14-a6324c651191",
            "title": "Vittorio Emmanuel II Monument",
            "time": "17:00",
            "category": "landmark",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8947784,
            "lng": 12.4829954,
            "note": ""
          },
          {
            "id": "9b7eaf23-6015-4566-956a-0534562a01d3",
            "title": "Bona",
            "time": "",
            "category": "restaurant",
            "address": "Roma, Lazio, Italia",
            "lat": 41.895839,
            "lng": 12.4786321,
            "note": ""
          }
        ]
      },
      {
        "id": "c42be62c-b8a4-416f-97f3-ff97025dc938",
        "date": "2027-03-09",
        "stops": [
          {
            "id": "da6d818e-5a5d-4d8e-9bbf-94505e6c68a5",
            "title": "Fonte di Trevi",
            "time": "08:30",
            "category": "landmark",
            "address": "Roma, Lazio, Italia",
            "lat": 41.9010674,
            "lng": 12.4832476,
            "note": ""
          },
          {
            "id": "e79f1c9e-cded-4e6f-84b9-dad4268958b3",
            "title": "L'Antico Forno",
            "time": "",
            "category": "shopping",
            "address": "Roma, Lazio, Italia",
            "lat": 41.900602,
            "lng": 12.4830648,
            "note": ""
          },
          {
            "id": "6824f02d-dd75-40e4-bff7-11318a7ab297",
            "title": "Igreja de Santo Inácio de Loyola",
            "time": "",
            "category": "other",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8988672,
            "lng": 12.4797821,
            "note": ""
          },
          {
            "id": "e474ea4a-feb6-449c-bce8-c6de16b28b98",
            "title": "Panteão",
            "time": "",
            "category": "landmark",
            "address": "Roma, RM, Italia",
            "lat": 41.8985558,
            "lng": 12.4768317,
            "note": ""
          },
          {
            "id": "fb625211-0a0d-4e7b-834f-98ce18db5a77",
            "title": "All’antico Vinaio Italia S.R.L.",
            "time": "",
            "category": "restaurant",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8999347,
            "lng": 12.4763666,
            "note": ""
          },
          {
            "id": "1c083cb2-b611-4d27-b329-2b455ac5d6a2",
            "title": "La Romana",
            "time": "",
            "category": "restaurant",
            "address": "Roma, Lazio, Italia",
            "lat": 41.896652,
            "lng": 12.4741091,
            "note": ""
          },
          {
            "id": "a4426ccb-633f-4933-b354-a865fd5b17c7",
            "title": "Castel Sant'Angelo",
            "time": "",
            "category": "other",
            "address": "Roma, Lazio, Italia",
            "lat": 41.9031434,
            "lng": 12.4663496,
            "note": ""
          },
          {
            "id": "b6cc2d81-f53e-4fec-85fc-26096bd76d30",
            "title": "Pastasciutta",
            "time": "",
            "category": "restaurant",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8998653,
            "lng": 12.4837188,
            "note": ""
          }
        ]
      },
      {
        "id": "d9b5130e-02bd-462d-9ccb-bfbe025f6500",
        "date": "2027-03-10",
        "stops": [
          {
            "id": "9a30baff-1911-45f0-889c-77ecc79b76c2",
            "title": "Cidade do Vaticano",
            "time": "",
            "category": "other",
            "address": "Cidade do Vaticano",
            "lat": 41.903148,
            "lng": 12.4538014,
            "note": ""
          },
          {
            "id": "36ddbb54-146a-4cb3-9577-bc35873a98f8",
            "title": "Basílica de São Pedro",
            "time": "",
            "category": "landmark",
            "address": "Città del Vaticano",
            "lat": 41.9021573,
            "lng": 12.4531853,
            "note": ""
          },
          {
            "id": "483e0ccd-e4ba-4efd-ac22-0b20da7e01af",
            "title": "Capela Sistina",
            "time": "",
            "category": "museum",
            "address": "Città del Vaticano",
            "lat": 41.9029438,
            "lng": 12.4543977,
            "note": ""
          },
          {
            "id": "3ecd518b-8644-4ded-97ea-b54b600a2fe7",
            "title": "Pinsa 'Mpò",
            "time": "",
            "category": "restaurant",
            "address": "Roma, Lazio, Italia",
            "lat": 41.9068626,
            "lng": 12.4581747,
            "note": ""
          },
          {
            "id": "cf36a505-56ba-40d0-a1bf-7a9a42e25374",
            "title": "Primark",
            "time": "",
            "category": "shopping",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8081774,
            "lng": 12.4859236,
            "note": ""
          },
          {
            "id": "182e387d-b55a-4677-8d18-a94b81659cd0",
            "title": "Trieste Pizza",
            "time": "",
            "category": "restaurant",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8963197,
            "lng": 12.4940613,
            "note": ""
          }
        ]
      },
      {
        "id": "ef44a2c9-655f-4261-933e-e6b5e8c4ed72",
        "date": "2027-03-11",
        "stops": [
          {
            "id": "8eaa6d83-a8cc-45f3-ae7b-16fa70eb63e3",
            "title": "Fórum Romano",
            "time": "",
            "category": "landmark",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8901662,
            "lng": 12.4874479,
            "note": ""
          },
          {
            "id": "26126a0f-968b-45b8-9d45-240e3acc2b3e",
            "title": "Coliseu",
            "time": "",
            "category": "landmark",
            "address": "Roma, Lazio, Italia",
            "lat": 41.89018,
            "lng": 12.49231,
            "note": ""
          },
          {
            "id": "d7ef1a1f-9e85-44a8-b163-9dfc83f451b4",
            "title": "Carlo Menta",
            "time": "",
            "category": "restaurant",
            "address": "Roma, Lazio, Italia",
            "lat": 41.8896618,
            "lng": 12.4728352,
            "note": ""
          }
        ]
      },
      {
        "id": "651e2d3b-4bbb-4cef-9682-75ec12859500",
        "date": "2027-03-12",
        "stops": [
          {
            "id": "f1f17f1a-6721-4bbc-abda-98705e2cdb56",
            "title": "Aeroporto di Roma Fiumicino",
            "time": "10:00",
            "category": "airport",
            "address": "Fiumicino, Lazio, Italia",
            "lat": 41.7958694,
            "lng": 12.2518135,
            "note": ""
          }
        ]
      }
    ]
  }
];
