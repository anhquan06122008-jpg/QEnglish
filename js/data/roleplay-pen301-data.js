/* ==========================================================================
   QEnglish - PEN301 Speaking Role Play Official Dataset (Units 1–10)
   Source: PEN301 Speaking Role Play Exam Cards (Cards 1–10, Pages 1–20)
   All poster details, question prompts, timings, and Part 2 discussion
   questions are extracted faithfully from the provided PEN301 PDF.
   ========================================================================== */

const PEN301_ROLEPLAY_UNITS = [
    {
        unitNumber: 1,
        id: "pen301-unit-1",
        unitTitle: "UNIT 1 – EATING WELL",
        shortTitle: "Eating Well",
        cardLabel: "Card 1: Eating Well",
        icon: "🥗",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về quán cà phê ăn uống lành mạnh (Green Leaf Healthy Café) và lớp học nấu ăn ít béo (Healthy Cooking Workshop), sau đó thảo luận Part 2 về thói quen ăn uống.",
        topics: [
            {
                id: "pen301-u1-card1",
                unitNumber: 1,
                unitTitle: "UNIT 1 – EATING WELL",
                cardTitle: "Card 1: Eating Well",
                title: "Green Leaf Healthy Café & Healthy Cooking Workshop",
                shortDescVi: "Nhập vai trao đổi thông tin về Green Leaf Healthy Café và Healthy Cooking Workshop (Part 1), tiếp nối bằng thảo luận về ăn uống lành mạnh (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "GREEN LEAF HEALTHY CAFÉ",
                    posterTagline: "Eat Well, Live Better!",
                    posterDetails: [
                        { label: "Location", value: "45 Le Loi Street (next to the City Park)" },
                        { label: "Opening Hours", value: "Monday – Sunday, 7:00 AM – 9:00 PM" },
                        { label: "Special Menu", value: "Fresh organic salads, grilled salmon, smoothies" },
                        { label: "Price", value: "Lunch combos from $8" },
                        { label: "Note", value: "No sugar or fast food! Bring your own cup for 10% off." }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "HEALTHY COOKING WORKSHOP",
                    questionPrompts: [
                        "when / workshop?",
                        "where / take place?",
                        "what / learn to cook?",
                        "how much / cost?",
                        "how / register?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "HEALTHY COOKING WORKSHOP",
                    posterTagline: "Learn to Cook Low-Fat Meals!",
                    posterDetails: [
                        { label: "Date & Time", value: "Sunday, 10th November, 2:00 PM – 5:00 PM" },
                        { label: "Place", value: "Community Kitchen, Room 204" },
                        { label: "What You Learn", value: "Healthy soups, vegetarian dishes, fruit desserts" },
                        { label: "Fee", value: "$20 per person (ingredients included)" },
                        { label: "Registration", value: "Call 090-555-1234" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "GREEN LEAF HEALTHY CAFÉ",
                    questionPrompts: [
                        "where / café?",
                        "when / open?",
                        "what / special menu?",
                        "how much / lunch combos?",
                        "what / bring for a discount?"
                    ]
                },
                part2Questions: [
                    "What do you usually eat to stay healthy, and do you like cooking at home?",
                    "Which place would you prefer to visit: the Green Leaf Healthy Café or the Healthy Cooking Workshop? Why?"
                ]
            }
        ]
    },
    {
        unitNumber: 2,
        id: "pen301-unit-2",
        unitTitle: "UNIT 2 – LOOKING GOOD",
        shortTitle: "Looking Good",
        cardLabel: "Card 2: Looking Good",
        icon: "💇",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về salon làm đẹp (Glow Beauty & Hair Salon) và phòng tập thể hình (Active Fit Gym & Yoga), sau đó thảo luận Part 2 về chăm sóc ngoại hình và giữ dáng.",
        topics: [
            {
                id: "pen301-u2-card2",
                unitNumber: 2,
                unitTitle: "UNIT 2 – LOOKING GOOD",
                cardTitle: "Card 2: Looking Good",
                title: "Glow Beauty & Hair Salon & Active Fit Gym & Yoga",
                shortDescVi: "Nhập vai hỏi đáp thông tin về Glow Beauty & Hair Salon và Active Fit Gym & Yoga (Part 1), tiếp nối bằng thảo luận về thói quen giữ dáng (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "GLOW BEAUTY & HAIR SALON",
                    posterTagline: "New Look, New You!",
                    posterDetails: [
                        { label: "Address", value: "120 Nguyen Hue Boulevard" },
                        { label: "Services", value: "Haircuts, hair coloring, facials, manicures" },
                        { label: "Weekend Special", value: "20% off all haircuts" },
                        { label: "Open", value: "Tuesday – Sunday (9:00 AM – 8:00 PM)" },
                        { label: "Booking", value: "Visit www.glowsalon.vn" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "ACTIVE FIT GYM & YOGA",
                    questionPrompts: [
                        "what classes / have?",
                        "when / classes?",
                        "how much / membership?",
                        "what / free gift?",
                        "what / bring?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "ACTIVE FIT GYM & YOGA",
                    posterTagline: "Get in Shape This Summer!",
                    posterDetails: [
                        { label: "Classes", value: "Yoga, Zumba, weight training" },
                        { label: "Schedule", value: "Morning (6:00 AM – 9:00 AM) & Evening (5:00 PM – 9:00 PM)" },
                        { label: "Membership", value: "$35 per month" },
                        { label: "Free Gift", value: "Free gym bag for new members" },
                        { label: "What to Bring", value: "Sportswear and sneakers" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "GLOW BEAUTY & HAIR SALON",
                    questionPrompts: [
                        "where / salon?",
                        "what services / offer?",
                        "what / weekend special?",
                        "when / open?",
                        "how / book an appointment?"
                    ]
                },
                part2Questions: [
                    "What do you do in your free time to look good and stay in shape?",
                    "How often do you go to a hair salon or a gym?"
                ]
            }
        ]
    },
    {
        unitNumber: 3,
        id: "pen301-unit-3",
        unitTitle: "UNIT 3 – MOVIES",
        shortTitle: "Movies",
        cardLabel: "Card 3: Movies",
        icon: "🎬",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về suất chiếu mới tại rạp (Starlight Cinema – New Release) và đêm chiếu phim ngoài trời (Outdoor Movie Night), tiếp nối bằng thảo luận về phim ảnh.",
        topics: [
            {
                id: "pen301-u3-card3",
                unitNumber: 3,
                unitTitle: "UNIT 3 – MOVIES",
                cardTitle: "Card 3: Movies",
                title: "Starlight Cinema & Outdoor Movie Night",
                shortDescVi: "Nhập vai hỏi đáp thông tin về phim mới tại Starlight Cinema và Outdoor Movie Night (Part 1), tiếp nối bằng thảo luận về thể loại phim yêu thích (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "STARLIGHT CINEMA – NEW RELEASE",
                    posterTagline: "\"THE LAST JOURNEY\" (Sci-Fi / Adventure)",
                    posterDetails: [
                        { label: "Showtimes", value: "Friday & Saturday at 7:30 PM and 9:45 PM" },
                        { label: "Ticket Price", value: "$10 (Students: $7 with ID)" },
                        { label: "Director", value: "James Cameron" },
                        { label: "Age Rating", value: "PG-13" },
                        { label: "Snack Deal", value: "Free popcorn with 2 tickets!" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "OUTDOOR MOVIE NIGHT",
                    questionPrompts: [
                        "what / name of the movie?",
                        "when / movie night?",
                        "where / watch?",
                        "how much / tickets?",
                        "what / bring?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "OUTDOOR MOVIE NIGHT",
                    posterTagline: "\"LAUGH OUT LOUD\" (Comedy)",
                    posterDetails: [
                        { label: "Date", value: "Saturday, 22nd August, 8:00 PM" },
                        { label: "Location", value: "Central Park Green Lawn" },
                        { label: "Admission", value: "Free for everyone!" },
                        { label: "Food & Drinks", value: "Food trucks available at the park" },
                        { label: "Reminder", value: "Bring a blanket or folding chair!" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "STARLIGHT CINEMA – NEW RELEASE",
                    questionPrompts: [
                        "what kind / movie?",
                        "when / showtimes?",
                        "how much / student ticket?",
                        "who / director?",
                        "what / snack deal?"
                    ]
                },
                part2Questions: [
                    "What kind of movies do you like watching most, and who is your favorite actor or director?",
                    "Do you prefer watching movies at a cinema or at an outdoor movie night? Why?"
                ]
            }
        ]
    },
    {
        unitNumber: 4,
        id: "pen301-unit-4",
        unitTitle: "UNIT 4 – MAKING FRIENDS",
        shortTitle: "Making Friends",
        cardLabel: "Card 4: Making Friends",
        icon: "🤝",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về câu lạc bộ tiếng Anh (International English Club) và nhóm dã ngoại cuối tuần (Weekend Hiking & Picnic Group), thảo luận Part 2 về cách kết bạn.",
        topics: [
            {
                id: "pen301-u4-card4",
                unitNumber: 4,
                unitTitle: "UNIT 4 – MAKING FRIENDS",
                cardTitle: "Card 4: Making Friends",
                title: "International English Club & Weekend Hiking & Picnic Group",
                shortDescVi: "Nhập vai hỏi đáp thông tin về International English Club và Weekend Hiking & Picnic Group (Part 1), tiếp nối bằng thảo luận về kết bạn mới (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "INTERNATIONAL ENGLISH CLUB",
                    posterTagline: "Meet New People & Practice English!",
                    posterDetails: [
                        { label: "When", value: "Every Wednesday, 6:30 PM – 8:30 PM" },
                        { label: "Where", value: "Harmony Coffee House (2nd Floor)" },
                        { label: "Activities", value: "Board games, small talk, topic discussions" },
                        { label: "Cost", value: "Free (just buy 1 drink)" },
                        { label: "Contact", value: "Email englishclub@gmail.com" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "WEEKEND HIKING & PICNIC GROUP",
                    questionPrompts: [
                        "when / trip?",
                        "where / meet?",
                        "where / go?",
                        "how many people / join?",
                        "what / pack?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "WEEKEND HIKING & PICNIC GROUP",
                    posterTagline: "Make Friends in Nature!",
                    posterDetails: [
                        { label: "Date", value: "Sunday, 14th June, 7:00 AM" },
                        { label: "Meeting Point", value: "City Bus Station, Gate 2" },
                        { label: "Destination", value: "Ba Vi National Park" },
                        { label: "Group Size", value: "15–20 people (ages 18–30)" },
                        { label: "What to Pack", value: "Water, snacks, and comfortable shoes" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "INTERNATIONAL ENGLISH CLUB",
                    questionPrompts: [
                        "when / club meet?",
                        "where / take place?",
                        "what activities / do?",
                        "how much / cost?",
                        "how / contact?"
                    ]
                },
                part2Questions: [
                    "Where do you usually go to meet new people and make friends?",
                    "Do you prefer joining a speaking club or going on an outdoor trip with a group? Why?"
                ]
            }
        ]
    },
    {
        unitNumber: 5,
        id: "pen301-unit-5",
        unitTitle: "UNIT 5 – AWAY FROM HOME",
        shortTitle: "Away from Home",
        cardLabel: "Card 5: Away from Home",
        icon: "🏨",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về khách sạn nghỉ dưỡng (Sunshine Beach Hotel – Nha Trang) và chương trình ở nhà dân (Student Homestay Program in Melbourne), thảo luận Part 2 về lưu trú khi xa nhà.",
        topics: [
            {
                id: "pen301-u5-card5",
                unitNumber: 5,
                unitTitle: "UNIT 5 – AWAY FROM HOME",
                cardTitle: "Card 5: Away from Home",
                title: "Sunshine Beach Hotel & Student Homestay Program",
                shortDescVi: "Nhập vai hỏi đáp thông tin về Sunshine Beach Hotel – Nha Trang và Student Homestay Program in Melbourne (Part 1), tiếp nối bằng thảo luận về chỗ ở khi đi xa (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "SUNSHINE BEACH HOTEL – NHA TRANG",
                    posterTagline: "Your Home Away from Home!",
                    posterDetails: [
                        { label: "Room Types", value: "Single ($50/night) & Double ($80/night)" },
                        { label: "Facilities", value: "Swimming pool, free Wi-Fi, airport shuttle" },
                        { label: "Check-in / Check-out", value: "2:00 PM / 12:00 PM" },
                        { label: "Breakfast", value: "Free buffet breakfast from 6:30 AM – 9:30 AM" },
                        { label: "Reservations", value: "Call (+84) 258-388-9999" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "STUDENT HOMESTAY PROGRAM IN MELBOURNE",
                    questionPrompts: [
                        "how long / program?",
                        "what / included?",
                        "how far / from school?",
                        "how much / total fee?",
                        "when / application deadline?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "STUDENT HOMESTAY PROGRAM IN MELBOURNE",
                    posterTagline: "Live with a Local Family!",
                    posterDetails: [
                        { label: "Duration", value: "4 weeks (July 1 – July 28)" },
                        { label: "Included", value: "Private bedroom, 2 meals a day, laundry" },
                        { label: "Distance to School", value: "15 minutes by bus" },
                        { label: "Total Fee", value: "$950" },
                        { label: "Application Deadline", value: "May 15th" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "SUNSHINE BEACH HOTEL – NHA TRANG",
                    questionPrompts: [
                        "how much / double room?",
                        "what facilities / hotel have?",
                        "what time / check-in?",
                        "when / breakfast?",
                        "how / make a reservation?"
                    ]
                },
                part2Questions: [
                    "When you travel, do you prefer staying in a hotel or living with a host family? Why?",
                    "What is the most important thing for you when you are away from home (for example, good food, Wi-Fi, or friendly people)?"
                ]
            }
        ]
    },
    {
        unitNumber: 6,
        id: "pen301-unit-6",
        unitTitle: "UNIT 6 – DRIVING AROUND",
        shortTitle: "Driving Around",
        cardLabel: "Card 6: Driving Around",
        icon: "🚗",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về dịch vụ thuê xe (Fastlane Car Rental) và trường dạy lái xe (Safe Driving School), thảo luận Part 2 về lái xe và an toàn giao thông.",
        topics: [
            {
                id: "pen301-u6-card6",
                unitNumber: 6,
                unitTitle: "UNIT 6 – DRIVING AROUND",
                cardTitle: "Card 6: Driving Around",
                title: "Fastlane Car Rental & Safe Driving School",
                shortDescVi: "Nhập vai hỏi đáp thông tin về Fastlane Car Rental và Safe Driving School (Part 1), tiếp nối bằng thảo luận về giao thông và phương tiện di chuyển (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "FASTLANE CAR RENTAL",
                    posterTagline: "Drive Your Own Adventure!",
                    posterDetails: [
                        { label: "Location", value: "Tan Son Nhat Airport, Terminal 1" },
                        { label: "Car Types", value: "Compact cars ($30/day) & SUVs ($55/day)" },
                        { label: "Included", value: "Unlimited mileage and basic insurance" },
                        { label: "Requirements", value: "Valid driver's license and passport" },
                        { label: "Booking", value: "Visit www.fastlanerentals.vn" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "SAFE DRIVING SCHOOL",
                    questionPrompts: [
                        "how long / course?",
                        "when / classes?",
                        "what / learn?",
                        "how much / total fee?",
                        "how / contact?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "SAFE DRIVING SCHOOL",
                    posterTagline: "Learn to Drive with Confidence!",
                    posterDetails: [
                        { label: "Course Length", value: "4 weeks (Mondays & Wednesdays)" },
                        { label: "Class Times", value: "5:30 PM – 7:30 PM" },
                        { label: "What You Learn", value: "Traffic signs, parking, highway driving" },
                        { label: "Total Fee", value: "$250 (practice car included)" },
                        { label: "Contact", value: "Call 090-888-4321" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "FASTLANE CAR RENTAL",
                    questionPrompts: [
                        "where / car rental?",
                        "how much / SUV?",
                        "what / included?",
                        "what documents / need?",
                        "how / book a car?"
                    ]
                },
                part2Questions: [
                    "Do you know how to drive, or do you prefer using public transportation? Why?",
                    "What are some common traffic problems in your city, and how can drivers stay safe?"
                ]
            }
        ]
    },
    {
        unitNumber: 7,
        id: "pen301-unit-7",
        unitTitle: "UNIT 7 – DOING THE RIGHT THING",
        shortTitle: "Doing the Right Thing",
        cardLabel: "Card 7: Doing the Right Thing",
        icon: "🌍",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về ngày tình nguyện dọn biển (Clean Beach Volunteer Day) và chiến dịch thiện nguyện mùa đông (Winter Charity Drive), thảo luận Part 2 về hoạt động thiện nguyện và ứng xử đúng đắn.",
        topics: [
            {
                id: "pen301-u7-card7",
                unitNumber: 7,
                unitTitle: "UNIT 7 – DOING THE RIGHT THING",
                cardTitle: "Card 7: Doing the Right Thing",
                title: "Clean Beach Volunteer Day & Winter Charity Drive",
                shortDescVi: "Nhập vai hỏi đáp thông tin về Clean Beach Volunteer Day và Winter Charity Drive (Part 1), tiếp nối bằng thảo luận về tình nguyện và đạo đức (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "CLEAN BEACH VOLUNTEER DAY",
                    posterTagline: "Protect Our Ocean!",
                    posterDetails: [
                        { label: "Date & Time", value: "Saturday, 18th July, 7:30 AM – 11:30 AM" },
                        { label: "Meeting Point", value: "My Khe Beach Main Entrance" },
                        { label: "Activities", value: "Collecting plastic waste and planting trees" },
                        { label: "Provided", value: "Gloves, trash bags, and free lunch" },
                        { label: "Sign Up", value: "Email cleanbeach@ngo.org" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "WINTER CHARITY DRIVE",
                    questionPrompts: [
                        "what / donate?",
                        "where / drop off items?",
                        "when / collection dates?",
                        "what time / center open?",
                        "what / note about clothes?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "WINTER CHARITY DRIVE",
                    posterTagline: "Help Families in Need!",
                    posterDetails: [
                        { label: "What to Donate", value: "Warm clothes, blankets, canned food" },
                        { label: "Drop-off Location", value: "City Community Center (Room 101)" },
                        { label: "Collection Dates", value: "December 1 – December 20" },
                        { label: "Opening Hours", value: "8:00 AM – 6:00 PM daily" },
                        { label: "Note", value: "Please make sure all clothes are clean!" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "CLEAN BEACH VOLUNTEER DAY",
                    questionPrompts: [
                        "when / volunteer day?",
                        "where / meet?",
                        "what activities / do?",
                        "what / provided?",
                        "how / sign up?"
                    ]
                },
                part2Questions: [
                    "Have you ever done volunteer work or donated money or clothes to charity?",
                    "What would you do if you found a wallet with money and an ID card on the street?"
                ]
            }
        ]
    },
    {
        unitNumber: 8,
        id: "pen301-unit-8",
        unitTitle: "UNIT 8 – ENJOYING THE ARTS",
        shortTitle: "Enjoying the Arts",
        cardLabel: "Card 8: Enjoying the Arts",
        icon: "🎨",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về triển lãm mỹ thuật hiện đại (Modern Art Exhibition) và buổi học vẽ cuối tuần (Weekend Painting Workshop), thảo luận Part 2 về nghệ thuật và năng khiếu.",
        topics: [
            {
                id: "pen301-u8-card8",
                unitNumber: 8,
                unitTitle: "UNIT 8 – ENJOYING THE ARTS",
                cardTitle: "Card 8: Enjoying the Arts",
                title: "Modern Art Exhibition & Weekend Painting Workshop",
                shortDescVi: "Nhập vai hỏi đáp thông tin về Modern Art Exhibition và Weekend Painting Workshop (Part 1), tiếp nối bằng thảo luận về nghệ thuật (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "MODERN ART EXHIBITION",
                    posterTagline: "\"Colors of Vietnam\"",
                    posterDetails: [
                        { label: "Venue", value: "Fine Arts Museum, 97 Pho Duc Chinh Street" },
                        { label: "Dates", value: "October 5 – October 30" },
                        { label: "Opening Hours", value: "Tuesday – Sunday, 9:00 AM – 5:00 PM" },
                        { label: "Ticket Price", value: "$5 (Free for students on Sundays)" },
                        { label: "Special Event", value: "Meet the artists every Saturday at 2:00 PM" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "WEEKEND PAINTING WORKSHOP",
                    questionPrompts: [
                        "when / workshop?",
                        "where / studio?",
                        "what / paint?",
                        "how much / fee?",
                        "how / book a spot?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "WEEKEND PAINTING WORKSHOP",
                    posterTagline: "Discover Your Inner Artist!",
                    posterDetails: [
                        { label: "When", value: "Sunday, 12th April, 1:30 PM – 4:30 PM" },
                        { label: "Place", value: "Creative Art Studio (District 3)" },
                        { label: "Topic", value: "Landscape painting with watercolors" },
                        { label: "Fee", value: "$18 (brushes, paint, and canvas included)" },
                        { label: "Booking", value: "Message Creative Art Studio on Facebook" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "MODERN ART EXHIBITION",
                    questionPrompts: [
                        "where / exhibition?",
                        "when / exhibition?",
                        "what time / museum open?",
                        "how much / ticket?",
                        "what / special event?"
                    ]
                },
                part2Questions: [
                    "Do you like visiting art museums or galleries? Why or why not?",
                    "Can you draw, paint, or play a musical instrument, or would you like to learn?"
                ]
            }
        ]
    },
    {
        unitNumber: 9,
        id: "pen301-unit-9",
        unitTitle: "UNIT 9 – TECHNOLOGY",
        shortTitle: "Technology",
        cardLabel: "Card 9: Technology",
        icon: "💻",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về triển lãm công nghệ (Tech World Expo 2026) và cửa hàng sửa chữa điện thoại/laptop (QuickFix Phone & Laptop Repair), thảo luận Part 2 về thiết bị công nghệ.",
        topics: [
            {
                id: "pen301-u9-card9",
                unitNumber: 9,
                unitTitle: "UNIT 9 – TECHNOLOGY",
                cardTitle: "Card 9: Technology",
                title: "Tech World Expo 2026 & QuickFix Phone & Laptop Repair",
                shortDescVi: "Nhập vai hỏi đáp thông tin về Tech World Expo 2026 và QuickFix Phone & Laptop Repair (Part 1), tiếp nối bằng thảo luận về sử dụng thiết bị điện tử (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "TECH WORLD EXPO 2026",
                    posterTagline: "Explore the Future Today!",
                    posterDetails: [
                        { label: "Date", value: "Saturday & Sunday, November 14–15" },
                        { label: "Location", value: "Saigon Exhibition Center (Hall A)" },
                        { label: "Highlights", value: "Smart home devices, robots, VR gaming" },
                        { label: "Entry Fee", value: "$12 per day" },
                        { label: "Free Gift", value: "Free phone stand for the first 200 visitors" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "QUICKFIX PHONE & LAPTOP REPAIR",
                    questionPrompts: [
                        "what services / offer?",
                        "where / shop?",
                        "when / open?",
                        "how long / warranty?",
                        "what / student discount?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "QUICKFIX PHONE & LAPTOP REPAIR",
                    posterTagline: "Fast & Reliable Service!",
                    posterDetails: [
                        { label: "Services", value: "Screen replacement, battery repair, virus removal" },
                        { label: "Address", value: "88 Cach Mang Thang Tam Street" },
                        { label: "Opening Hours", value: "Monday – Saturday, 8:30 AM – 8:00 PM" },
                        { label: "Warranty", value: "6-month warranty on all repairs" },
                        { label: "Discount", value: "15% off for students" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "TECH WORLD EXPO 2026",
                    questionPrompts: [
                        "when / expo?",
                        "where / take place?",
                        "what / see at the expo?",
                        "how much / entry fee?",
                        "what / free gift?"
                    ]
                },
                part2Questions: [
                    "Which electronic device could you not live without, and how do you use it every day?",
                    "Do you think people spend too much time on their smartphones and computers? Why?"
                ]
            }
        ]
    },
    {
        unitNumber: 10,
        id: "pen301-unit-10",
        unitTitle: "UNIT 10 – SHARING LIFE EXPERIENCES",
        shortTitle: "Sharing Life Experiences",
        cardLabel: "Card 10: Sharing Life Experiences",
        icon: "🤿",
        cefrLevel: "A2–B1",
        prepSeconds: 120,
        speakTimeLabel: "3–4 mins. to speak",
        descriptionVi: "Trao đổi thông tin về đêm chia sẻ trải nghiệm du lịch (Travel Stories Night) và khóa học lặn biển cho người mới (Scuba Diving Course for Beginners), thảo luận Part 2 về trải nghiệm đáng nhớ.",
        topics: [
            {
                id: "pen301-u10-card10",
                unitNumber: 10,
                unitTitle: "UNIT 10 – SHARING LIFE EXPERIENCES",
                cardTitle: "Card 10: Sharing Life Experiences",
                title: "Travel Stories Night & Scuba Diving Course for Beginners",
                shortDescVi: "Nhập vai hỏi đáp thông tin về Travel Stories Night và Scuba Diving Course for Beginners (Part 1), tiếp nối bằng thảo luận về trải nghiệm mạo hiểm (Part 2).",
                timingNote: "Part 1. Role play. (2 mins. to prepare; 3–4 mins. to speak)",
                prepSeconds: 120,
                studentA: {
                    posterHeader: "Student A (Poster Information)",
                    posterTitle: "TRAVEL STORIES NIGHT",
                    posterTagline: "Share Your Adventures!",
                    posterDetails: [
                        { label: "When", value: "Friday, 25th September, 7:00 PM – 9:30 PM" },
                        { label: "Where", value: "Wanderlust Café (Rooftop)" },
                        { label: "Activities", value: "Photo sharing, travel talks, Q&A session" },
                        { label: "Admission", value: "$5 (includes 1 free drink)" },
                        { label: "To Speak (to Give a Speech)", value: "Register at www.wanderlustcafe.com" }
                    ],
                    promptsHeader: "Student A (Question Prompts)",
                    promptsTargetTitle: "SCUBA DIVING COURSE FOR BEGINNERS",
                    questionPrompts: [
                        "where / course?",
                        "how long / course?",
                        "what / included?",
                        "how much / price?",
                        "what / requirement?"
                    ]
                },
                studentB: {
                    posterHeader: "Student B (Poster Information)",
                    posterTitle: "SCUBA DIVING COURSE FOR BEGINNERS",
                    posterTagline: "Try Something New!",
                    posterDetails: [
                        { label: "Location", value: "Phu Quoc Island" },
                        { label: "Duration", value: "3 days (Friday – Sunday)" },
                        { label: "Included", value: "Diving equipment, boat trips, certificate" },
                        { label: "Price", value: "$280 per person" },
                        { label: "Requirement", value: "Must know how to swim (ages 16+)" }
                    ],
                    promptsHeader: "Student B (Question Prompts)",
                    promptsTargetTitle: "TRAVEL STORIES NIGHT",
                    questionPrompts: [
                        "when / event?",
                        "where / take place?",
                        "what activities / have?",
                        "how much / admission?",
                        "how / register to speak?"
                    ]
                },
                part2Questions: [
                    "What is the most exciting or unusual experience you have ever had?",
                    "Would you like to try an extreme activity like scuba diving or skydiving? Why or why not?"
                ]
            }
        ]
    }
];
