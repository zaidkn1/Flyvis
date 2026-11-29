/**
 * ============================================================================
 * FLYVIS COMMERCIAL FLIGHT SEARCH & TRAVEL-FINTECH ENGINE (v6.0)
 * Flyvo does not offer card discounts or bank offers (removed 7 Nov 2026): every price is the full fare.
 * ============================================================================
 */

// Mascot safe stubs (mascot disabled)
window.triggerOttoReaction = window.triggerOttoReaction || function() {};
window.dismissOtterBubble = window.dismissOtterBubble || function() {};
window.triggerOttoBeachKeyFun = window.triggerOttoBeachKeyFun || function() {};
window.createOttoLockParticles = window.createOttoLockParticles || function() {};

// Global State
const FlyvisOtaState = {
  route: {
    origCode: "DEL",
    destCode: "DXB",
    origName: "New Delhi",
    destName: "Dubai",
    departureDate: "2026-10-25",
    returnDate: "",
    tripType: "oneway",
    cabinClass: "economy",
    travelers: 1
  },
  filters: {
    stops: { nonstop: true, "1stop": true, "2plus": true },
    timeWindow: "any",
    selectedAirlines: [],
    baggage: "standard",
    maxPrice: Infinity
  },
  rawFlights: [],
  filteredFlights: [],
  selectedFlightForBooking: null,
  pointsBurn: {
    points: 0,
    rate: 1.0,
    cashValue: 0
  },
  seatPreference: {
    type: "window",
    zone: "front",
    specificSeat: ""
  },
  currentBookingStep: 1,
  selectedPaymentMethod: 'upi',
  uploadedPassportFile: null,
  sortBy: "cheapest"
};

// Top Airport Catalog for Autocomplete
const OTA_AIRPORTS = [
  // Domestic India (Kerala)
  { code: "CNN", city: "Kannur", name: "Kannur International Airport (Mattannur)", country: "India" },
  { code: "COK", city: "Kochi", name: "Cochin International Airport (Nedumbassery)", country: "India" },
  { code: "CCJ", city: "Kozhikode", name: "Calicut International Airport (Karipur)", country: "India" },
  { code: "TRV", city: "Thiruvananthapuram", name: "Trivandrum International Airport", country: "India" },

  // Domestic India (Metros & Major Hubs)
  { code: "DEL", city: "New Delhi", name: "Indira Gandhi International Airport", country: "India" },
  { code: "BOM", city: "Mumbai", name: "Chhatrapati Shivaji Maharaj International Airport", country: "India" },
  { code: "BLR", city: "Bengaluru", name: "Kempegowda International Airport", country: "India" },
  { code: "HYD", city: "Hyderabad", name: "Rajiv Gandhi International Airport", country: "India" },
  { code: "MAA", city: "Chennai", name: "Chennai International Airport", country: "India" },
  { code: "CCU", city: "Kolkata", name: "Netaji Subhash Chandra Bose International Airport", country: "India" },
  { code: "AMD", city: "Ahmedabad", name: "Sardar Vallabhbhai Patel International Airport", country: "India" },
  { code: "PNQ", city: "Pune", name: "Pune International Airport", country: "India" },
  { code: "GOI", city: "Goa (Dabolim)", name: "Dabolim Airport", country: "India" },
  { code: "GOX", city: "Goa (Mopa)", name: "Manohar International Airport", country: "India" },

  // Domestic India (South Region)
  { code: "IXE", city: "Mangaluru", name: "Mangalore International Airport", country: "India" },
  { code: "CJB", city: "Coimbatore", name: "Coimbatore International Airport", country: "India" },
  { code: "TRZ", city: "Tiruchirappalli", name: "Trichy International Airport", country: "India" },
  { code: "IXM", city: "Madurai", name: "Madurai Airport", country: "India" },
  { code: "TCR", city: "Tuticorin", name: "Tuticorin Airport", country: "India" },
  { code: "SXV", city: "Salem", name: "Salem Airport", country: "India" },
  { code: "VGA", city: "Vijayawada", name: "Vijayawada International Airport", country: "India" },
  { code: "VTZ", city: "Visakhapatnam", name: "Visakhapatnam International Airport", country: "India" },
  { code: "TIR", city: "Tirupati", name: "Tirupati International Airport", country: "India" },
  { code: "RJA", city: "Rajahmundry", name: "Rajahmundry Airport", country: "India" },
  { code: "CDP", city: "Kadapa", name: "Kadapa Airport", country: "India" },
  { code: "KJB", city: "Kurnool", name: "Uyyalawada Narasimha Reddy Airport", country: "India" },
  { code: "MYQ", city: "Mysuru", name: "Mysore Airport (Mandakalli)", country: "India" },
  { code: "IXG", city: "Belagavi", name: "Belgaum Airport", country: "India" },
  { code: "HBX", city: "Hubballi", name: "Hubli Airport", country: "India" },
  { code: "GBI", city: "Kalaburagi", name: "Gulbarga Airport", country: "India" },
  { code: "RQY", city: "Shivamogga", name: "Kuvempu Airport", country: "India" },

  // Domestic India (North & Himalayan Region)
  { code: "LKO", city: "Lucknow", name: "Chaudhary Charan Singh International Airport", country: "India" },
  { code: "VNS", city: "Varanasi", name: "Lal Bahadur Shastri International Airport", country: "India" },
  { code: "AYJ", city: "Ayodhya", name: "Maharishi Valmiki International Airport", country: "India" },
  { code: "KNU", city: "Kanpur", name: "Kanpur Airport (Chakeri)", country: "India" },
  { code: "GOP", city: "Gorakhpur", name: "Mahayogi Gorakhnath Airport", country: "India" },
  { code: "BEK", city: "Bareilly", name: "Bareilly Airport", country: "India" },
  { code: "AGR", city: "Agra", name: "Agra Airport (Kheria)", country: "India" },
  { code: "HDX", city: "Hindon (Ghaziabad)", name: "Hindon Air Force Station", country: "India" },
  { code: "JAI", city: "Jaipur", name: "Jaipur International Airport", country: "India" },
  { code: "UDR", city: "Udaipur", name: "Maharana Pratap Airport", country: "India" },
  { code: "JDH", city: "Jodhpur", name: "Jodhpur Airport", country: "India" },
  { code: "JSA", city: "Jaisalmer", name: "Jaisalmer Airport", country: "India" },
  { code: "BKB", city: "Bikaner", name: "Nal Airport", country: "India" },
  { code: "KQH", city: "Kishangarh (Ajmer)", name: "Kishangarh Airport", country: "India" },
  { code: "IXC", city: "Chandigarh", name: "Shaheed Bhagat Singh International Airport", country: "India" },
  { code: "ATQ", city: "Amritsar", name: "Sri Guru Ram Dass Jee International Airport", country: "India" },
  { code: "SXR", city: "Srinagar", name: "Sheikh ul-Alam International Airport", country: "India" },
  { code: "IXJ", city: "Jammu", name: "Jammu Civil Enclave", country: "India" },
  { code: "IXL", city: "Leh", name: "Kushok Bakula Rimpochee Airport", country: "India" },
  { code: "DED", city: "Dehradun", name: "Jolly Grant Airport", country: "India" },
  { code: "PGH", city: "Pantnagar", name: "Pantnagar Airport (Nainital)", country: "India" },
  { code: "KUU", city: "Kullu", name: "Bhuntar Airport (Kullu-Manali)", country: "India" },
  { code: "DHM", city: "Dharamshala", name: "Kangra Airport (Gaggal)", country: "India" },
  { code: "SLV", city: "Shimla", name: "Shimla Airport (Jubbarhatti)", country: "India" },

  // Domestic India (East & Northeast Region)
  { code: "PAT", city: "Patna", name: "Jayprakash Narayan Airport", country: "India" },
  { code: "GAY", city: "Gaya", name: "Gaya Airport", country: "India" },
  { code: "DBR", city: "Darbhanga", name: "Darbhanga Airport", country: "India" },
  { code: "DGH", city: "Deoghar", name: "Deoghar Airport", country: "India" },
  { code: "IXR", city: "Ranchi", name: "Birsa Munda Airport", country: "India" },
  { code: "BBI", city: "Bhubaneswar", name: "Biju Patnaik International Airport", country: "India" },
  { code: "JRG", city: "Jharsuguda", name: "Veer Surendra Sai Airport", country: "India" },
  { code: "RRK", city: "Rourkela", name: "Rourkela Airport", country: "India" },
  { code: "RDP", city: "Durgapur", name: "Kazi Nazrul Islam Airport", country: "India" },
  { code: "IXB", city: "Bagdogra", name: "Bagdogra Airport (Siliguri/Darjeeling)", country: "India" },
  { code: "GAU", city: "Guwahati", name: "Lokpriya Gopinath Bordoloi International Airport", country: "India" },
  { code: "DIB", city: "Dibrugarh", name: "Dibrugarh Airport (Mohanbari)", country: "India" },
  { code: "IXS", city: "Silchar", name: "Silchar Airport (Kumbhirgram)", country: "India" },
  { code: "JRH", city: "Jorhat", name: "Jorhat Airport (Rowriah)", country: "India" },
  { code: "IXA", city: "Agartala", name: "Maharaja Bir Bikram Airport", country: "India" },
  { code: "IMF", city: "Imphal", name: "Bir Tikendrajit International Airport", country: "India" },
  { code: "DMU", city: "Dimapur", name: "Dimapur Airport", country: "India" },
  { code: "SHL", city: "Shillong", name: "Shillong Airport (Umroi)", country: "India" },
  { code: "AJL", city: "Aizawl", name: "Lengpui Airport", country: "India" },
  { code: "PYG", city: "Pakyong", name: "Pakyong Airport (Gangtok/Sikkim)", country: "India" },
  { code: "HGI", city: "Itanagar", name: "Donyi Polo Airport (Hollongi)", country: "India" },
  { code: "IXT", city: "Pasighat", name: "Pasighat Airport", country: "India" },
  { code: "TEI", city: "Tezu", name: "Tezu Airport", country: "India" },
  { code: "RUP", city: "Rupsi", name: "Rupsi Airport", country: "India" },

  // Domestic India (West & Central Region)
  { code: "NAG", city: "Nagpur", name: "Dr. Babasaheb Ambedkar International Airport", country: "India" },
  { code: "IDR", city: "Indore", name: "Devi Ahilya Bai Holkar Airport", country: "India" },
  { code: "BHO", city: "Bhopal", name: "Raja Bhoj Airport", country: "India" },
  { code: "GWL", city: "Gwalior", name: "Rajmata Vijaya Raje Scindia Airport", country: "India" },
  { code: "JLR", city: "Jabalpur", name: "Dumna Airport", country: "India" },
  { code: "HJR", city: "Khajuraho", name: "Khajuraho Airport", country: "India" },
  { code: "RPR", city: "Raipur", name: "Swami Vivekananda Airport", country: "India" },
  { code: "STV", city: "Surat", name: "Surat International Airport", country: "India" },
  { code: "BDQ", city: "Vadodara", name: "Vadodara Airport", country: "India" },
  { code: "HSR", city: "Rajkot", name: "Rajkot International Airport (Hirasar)", country: "India" },
  { code: "BHU", city: "Bhavnagar", name: "Bhavnagar Airport", country: "India" },
  { code: "JGA", city: "Jamnagar", name: "Jamnagar Airport", country: "India" },
  { code: "IXY", city: "Kandla", name: "Kandla Airport", country: "India" },
  { code: "IXK", city: "Keshod", name: "Keshod Airport (Junagadh)", country: "India" },
  { code: "PBD", city: "Porbandar", name: "Porbandar Airport", country: "India" },
  { code: "DIU", city: "Diu", name: "Diu Airport", country: "India" },
  { code: "BHJ", city: "Bhuj", name: "Bhuj Airport (Kutch)", country: "India" },
  { code: "SAG", city: "Shirdi", name: "Shirdi International Airport", country: "India" },
  { code: "ISK", city: "Nashik", name: "Nashik Airport (Ozar)", country: "India" },
  { code: "IXU", city: "Chhatrapati Sambhajinagar", name: "Aurangabad Airport", country: "India" },
  { code: "KLH", city: "Kolhapur", name: "Chhatrapati Rajaram Maharaj Airport", country: "India" },
  { code: "SDV", city: "Sindhudurg", name: "Sindhudurg Airport (Chipi)", country: "India" },
  { code: "NDC", city: "Nanded", name: "Shri Guru Gobind Singh Ji Airport", country: "India" },
  { code: "JLG", city: "Jalgaon", name: "Jalgaon Airport", country: "India" },

  // Domestic India (Islands)
  { code: "IXZ", city: "Port Blair", name: "Veer Savarkar International Airport (Andaman)", country: "India" },
  { code: "AGX", city: "Agatti", name: "Agatti Island Airport (Lakshadweep)", country: "India" },

  // Middle East & Gulf Hubs
  { code: "DXB", city: "Dubai", name: "Dubai International Airport", country: "United Arab Emirates" },
  { code: "SHJ", city: "Sharjah", name: "Sharjah International Airport", country: "United Arab Emirates" },
  { code: "AUH", city: "Abu Dhabi", name: "Zayed International Airport", country: "United Arab Emirates" },
  { code: "DWC", city: "Dubai Al Maktoum", name: "Al Maktoum International Airport", country: "United Arab Emirates" },
  { code: "DOH", city: "Doha", name: "Hamad International Airport", country: "Qatar" },
  { code: "BAH", city: "Bahrain", name: "Bahrain International Airport", country: "Bahrain" },
  { code: "KWI", city: "Kuwait", name: "Kuwait International Airport", country: "Kuwait" },
  { code: "MCT", city: "Muscat", name: "Muscat International Airport", country: "Oman" },
  { code: "SLL", city: "Salalah", name: "Salalah Airport", country: "Oman" },
  { code: "RUH", city: "Riyadh", name: "King Khalid International Airport", country: "Saudi Arabia" },
  { code: "JED", city: "Jeddah", name: "King Abdulaziz International Airport", country: "Saudi Arabia" },
  { code: "DMM", city: "Dammam", name: "King Fahd International Airport", country: "Saudi Arabia" },
  { code: "MED", city: "Medina", name: "Prince Mohammad bin Abdulaziz Airport", country: "Saudi Arabia" },

  // Southeast & East Asia
  { code: "SIN", city: "Singapore", name: "Singapore Changi Airport", country: "Singapore" },
  { code: "KUL", city: "Kuala Lumpur", name: "Kuala Lumpur International Airport", country: "Malaysia" },
  { code: "PEN", city: "Penang", name: "Penang International Airport", country: "Malaysia" },
  { code: "BKK", city: "Bangkok (Suvarnabhumi)", name: "Suvarnabhumi Airport", country: "Thailand" },
  { code: "DMK", city: "Bangkok (Don Mueang)", name: "Don Mueang International Airport", country: "Thailand" },
  { code: "HKT", city: "Phuket", name: "Phuket International Airport", country: "Thailand" },
  { code: "DPS", city: "Bali", name: "Ngurah Rai International Airport (Denpasar)", country: "Indonesia" },
  { code: "CGK", city: "Jakarta", name: "Soekarno-Hatta International Airport", country: "Indonesia" },
  { code: "SGN", city: "Ho Chi Minh City", name: "Tan Son Nhat International Airport", country: "Vietnam" },
  { code: "HAN", city: "Hanoi", name: "Noi Bai International Airport", country: "Vietnam" },
  { code: "MNL", city: "Manila", name: "Ninoy Aquino International Airport", country: "Philippines" },
  { code: "HKG", city: "Hong Kong", name: "Hong Kong International Airport", country: "Hong Kong" },
  { code: "TPE", city: "Taipei", name: "Taiwan Taoyuan International Airport", country: "Taiwan" },
  { code: "NRT", city: "Tokyo Narita", name: "Narita International Airport", country: "Japan" },
  { code: "HND", city: "Tokyo Haneda", name: "Tokyo Haneda Airport", country: "Japan" },
  { code: "KIX", city: "Osaka", name: "Kansai International Airport", country: "Japan" },
  { code: "ICN", city: "Seoul", name: "Incheon International Airport", country: "South Korea" },
  { code: "PVG", city: "Shanghai", name: "Shanghai Pudong International Airport", country: "China" },
  { code: "PEK", city: "Beijing", name: "Beijing Capital International Airport", country: "China" },
  { code: "CAN", city: "Guangzhou", name: "Guangzhou Baiyun International Airport", country: "China" },

  // South Asia Neighbors
  { code: "MLE", city: "Maldives (Male)", name: "Velana International Airport", country: "Maldives" },
  { code: "CMB", city: "Colombo", name: "Bandaranaike International Airport", country: "Sri Lanka" },
  { code: "KTM", city: "Kathmandu", name: "Tribhuvan International Airport", country: "Nepal" },
  { code: "DAC", city: "Dhaka", name: "Hazrat Shahjalal International Airport", country: "Bangladesh" },

  // Europe & United Kingdom
  { code: "LHR", city: "London Heathrow", name: "Heathrow Airport", country: "United Kingdom" },
  { code: "LGW", city: "London Gatwick", name: "Gatwick Airport", country: "United Kingdom" },
  { code: "MAN", city: "Manchester", name: "Manchester Airport", country: "United Kingdom" },
  { code: "EDI", city: "Edinburgh", name: "Edinburgh Airport", country: "United Kingdom" },
  { code: "CDG", city: "Paris", name: "Paris Charles de Gaulle Airport", country: "France" },
  { code: "ORY", city: "Paris Orly", name: "Paris Orly Airport", country: "France" },
  { code: "FRA", city: "Frankfurt", name: "Frankfurt Airport", country: "Germany" },
  { code: "MUC", city: "Munich", name: "Munich Airport", country: "Germany" },
  { code: "AMS", city: "Amsterdam", name: "Amsterdam Airport Schiphol", country: "Netherlands" },
  { code: "ZRH", city: "Zurich", name: "Zurich Airport", country: "Switzerland" },
  { code: "FCO", city: "Rome", name: "Rome Fiumicino Airport", country: "Italy" },
  { code: "MXP", city: "Milan", name: "Milan Malpensa Airport", country: "Italy" },
  { code: "MAD", city: "Madrid", name: "Adolfo Suárez Madrid-Barajas Airport", country: "Spain" },
  { code: "BCN", city: "Barcelona", name: "Josep Tarradellas Barcelona-El Prat Airport", country: "Spain" },
  { code: "VIE", city: "Vienna", name: "Vienna International Airport", country: "Austria" },
  { code: "BRU", city: "Brussels", name: "Brussels Airport", country: "Belgium" },
  { code: "DUB", city: "Dublin", name: "Dublin Airport", country: "Ireland" },
  { code: "CPH", city: "Copenhagen", name: "Copenhagen Airport", country: "Denmark" },
  { code: "ARN", city: "Stockholm", name: "Stockholm Arlanda Airport", country: "Sweden" },
  { code: "IST", city: "Istanbul", name: "Istanbul Airport", country: "Turkey" },

  // North America (US & Canada)
  { code: "JFK", city: "New York JFK", name: "John F. Kennedy International Airport", country: "United States" },
  { code: "EWR", city: "New York Newark", name: "Newark Liberty International Airport", country: "United States" },
  { code: "SFO", city: "San Francisco", name: "San Francisco International Airport", country: "United States" },
  { code: "LAX", city: "Los Angeles", name: "Los Angeles International Airport", country: "United States" },
  { code: "ORD", city: "Chicago", name: "O'Hare International Airport", country: "United States" },
  { code: "BOS", city: "Boston", name: "Logan International Airport", country: "United States" },
  { code: "IAD", city: "Washington Dulles", name: "Washington Dulles International Airport", country: "United States" },
  { code: "SEA", city: "Seattle", name: "Seattle-Tacoma International Airport", country: "United States" },
  { code: "DFW", city: "Dallas", name: "Dallas/Fort Worth International Airport", country: "United States" },
  { code: "MIA", city: "Miami", name: "Miami International Airport", country: "United States" },
  { code: "ATL", city: "Atlanta", name: "Hartsfield-Jackson Atlanta International Airport", country: "United States" },
  { code: "YYZ", city: "Toronto", name: "Toronto Pearson International Airport", country: "Canada" },
  { code: "YVR", city: "Vancouver", name: "Vancouver International Airport", country: "Canada" },
  { code: "YUL", city: "Montreal", name: "Montréal-Trudeau International Airport", country: "Canada" },

  // Australia & New Zealand
  { code: "SYD", city: "Sydney", name: "Sydney Kingsford Smith Airport", country: "Australia" },
  { code: "MEL", city: "Melbourne", name: "Melbourne Airport", country: "Australia" },
  { code: "BNE", city: "Brisbane", name: "Brisbane Airport", country: "Australia" },
  { code: "PER", city: "Perth", name: "Perth Airport", country: "Australia" },
  { code: "AKL", city: "Auckland", name: "Auckland Airport", country: "New Zealand" },

  // Africa & Indian Ocean
  { code: "CAI", city: "Cairo", name: "Cairo International Airport", country: "Egypt" },
  { code: "JNB", city: "Johannesburg", name: "O.R. Tambo International Airport", country: "South Africa" },
  { code: "CPT", city: "Cape Town", name: "Cape Town International Airport", country: "South Africa" },
  { code: "NBO", city: "Nairobi", name: "Jomo Kenyatta International Airport", country: "Kenya" },
  { code: "MRU", city: "Mauritius", name: "Sir Seewoosagur Ramgoolam International Airport", country: "Mauritius" }
];

// Airline Fleet & Colors
const AIRLINE_INFO = {
  "IndiGo": { code: "6E", color: "#001B94", textColor: "#fff" },
  "Air India": { code: "AI", color: "#E31837", textColor: "#fff" },
  "Air India Express": { code: "IX", color: "#F26522", textColor: "#fff" },
  "Akasa Air": { code: "QP", color: "#FF6600", textColor: "#fff" },
  "SpiceJet": { code: "SG", color: "#ED1C24", textColor: "#fff" },
  "Emirates": { code: "EK", color: "#D71A21", textColor: "#fff" },
  "flydubai": { code: "FZ", color: "#0066B3", textColor: "#fff" },
  "Qatar Airways": { code: "QR", color: "#5C0632", textColor: "#fff" },
  "Etihad": { code: "EY", color: "#BD9B60", textColor: "#fff" },
  "Etihad Airways": { code: "EY", color: "#BD9B60", textColor: "#fff" },
  "Gulf Air": { code: "GF", color: "#8E6D24", textColor: "#fff" },
  "Turkish Airlines": { code: "TK", color: "#C8102E", textColor: "#fff" },
  "Singapore Airlines": { code: "SQ", color: "#00205B", textColor: "#fff" },
  "THAI": { code: "TG", color: "#501A75", textColor: "#fff" },
  "Cathay Pacific": { code: "CX", color: "#006564", textColor: "#fff" },
  "British Airways": { code: "BA", color: "#075AAA", textColor: "#fff" },
  "Virgin Atlantic": { code: "VS", color: "#C8102E", textColor: "#fff" },
  "Lufthansa": { code: "LH", color: "#05164D", textColor: "#fff" },
  "EgyptAir": { code: "MS", color: "#002B49", textColor: "#fff" },
  "JAL": { code: "JL", color: "#CC0000", textColor: "#fff" },
  "Malaysia Airlines": { code: "MH", color: "#002B66", textColor: "#fff" },
  "Batik Air": { code: "OD", color: "#A81E23", textColor: "#fff" },
  "Air Arabia": { code: "G9", color: "#E31837", textColor: "#fff" },
  "Qantas": { code: "QF", color: "#E0001B", textColor: "#fff" },
  "Air France": { code: "AF", color: "#002157", textColor: "#fff" },
  "United Airlines": { code: "UA", color: "#002244", textColor: "#fff" },
  "KLM": { code: "KL", color: "#00A1DE", textColor: "#fff" },
  "ANA": { code: "NH", color: "#003296", textColor: "#fff" },
  "IndiGo + flydubai": { code: "6E+FZ", color: "#0066B3", textColor: "#fff" },
  "Akasa Air + Air Arabia": { code: "QP+G9", color: "#FF6600", textColor: "#fff" }
};

/**
 * ATPCO Baggage Policy Map — per-airline entitlements & paid SSR tiers
 * Source mirrors Amadeus Flight Offers includedCheckedBags + Branded Fares + SSR BAGS catalog.
 * includedKg: checked kg included in the base fare shown in results (ECONOMY base/promo class)
 * cabinKg: cabin bag allowance
 * tiers: Branded Fare families (fareBasis label, included kg, price delta vs base)
 * paidSlabs: SSR BAGS add-on catalog (weight, price in INR, note)
 */
const AIRLINE_BAGGAGE_POLICY = {
  // ── LCCs: Domestic India & Gulf ──────────────────────────────────────────
  "IndiGo": {
    includedKg: 0,         // Base "Saver / Lite" = 0 kg check-in
    cabinKg: 7,
    fareNote: "7kg Cabin Only (0kg Checked) — Lite Fare",
    fareNoteColor: "#D97706",
    tiers: [
      { label: "Lite",   bagKg: 0,  priceDelta: 0,    note: "No check-in bag" },
      { label: "Regular", bagKg: 15, priceDelta: 1200, note: "15kg check-in included" },
      { label: "Flexi+", bagKg: 25, priceDelta: 2500, note: "25kg + free seat selection" }
    ],
    paidSlabs: [
      { weight: 15, price: 1500, code: "0CC", label: "+15 kg Check-in Bag" },
      { weight: 20, price: 2200, code: "0CD", label: "+20 kg Check-in Bag" },
      { weight: 30, price: 3400, code: "0CE", label: "+30 kg Check-in Bag" }
    ]
  },
  "IndiGo + flydubai": {
    includedKg: 0,
    cabinKg: 7,
    fareNote: "7kg Cabin Only • Separate Baggage Rules (Re-check Landside)",
    fareNoteColor: "#DC2626",
    tiers: [
      { label: "Lite", bagKg: 0, priceDelta: 0, note: "Re-check bags landside" }
    ],
    paidSlabs: [
      { weight: 15, price: 2500, code: "0CC", label: "+15 kg Self-Transfer Bag" },
      { weight: 20, price: 3500, code: "0CD", label: "+20 kg Self-Transfer Bag" }
    ]
  },
  "Akasa Air + Air Arabia": {
    includedKg: 20,
    cabinKg: 7,
    fareNote: "20kg Bag (Re-check required at Layover City)",
    fareNoteColor: "#D97706",
    tiers: [
      { label: "Standard", bagKg: 20, priceDelta: 0, note: "Re-check bags landside" }
    ],
    paidSlabs: [
      { weight: 20, price: 0, code: "0CD", label: "20 kg Standard Bag" },
      { weight: 30, price: 2800, code: "0CE", label: "+30 kg Heavy Bag" }
    ]
  },
  "Air India Express": {
    includedKg: 15,
    cabinKg: 7,
    fareNote: "15kg Checked Bag Included",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Saver",  bagKg: 15, priceDelta: 0,    note: "15kg check-in included" },
      { label: "Value",  bagKg: 20, priceDelta: 900,  note: "20kg check-in included" },
      { label: "Flexi",  bagKg: 25, priceDelta: 1800, note: "25kg + free seat selection" }
    ],
    paidSlabs: [
      { weight: 5,  price: 600,  code: "0CA", label: "+5 kg top-up" },
      { weight: 10, price: 1100, code: "0CB", label: "+10 kg top-up" },
      { weight: 20, price: 2000, code: "0CD", label: "+20 kg total (extra 5kg)" }
    ]
  },
  "Akasa Air": {
    includedKg: 0,
    cabinKg: 7,
    fareNote: "7kg Cabin Only (0kg Checked) — Lite Fare",
    fareNoteColor: "#D97706",
    tiers: [
      { label: "Lite",   bagKg: 0,  priceDelta: 0,    note: "No check-in bag" },
      { label: "Value",  bagKg: 15, priceDelta: 1100, note: "15kg check-in included" },
      { label: "Flexi",  bagKg: 25, priceDelta: 2400, note: "25kg + free meal" }
    ],
    paidSlabs: [
      { weight: 15, price: 1400, code: "0CC", label: "+15 kg Check-in Bag" },
      { weight: 20, price: 2100, code: "0CD", label: "+20 kg Check-in Bag" }
    ]
  },
  "SpiceJet": {
    includedKg: 0,
    cabinKg: 7,
    fareNote: "7kg Cabin Only (0kg Checked) — SpiceSaver",
    fareNoteColor: "#D97706",
    tiers: [
      { label: "SpiceSaver", bagKg: 0,  priceDelta: 0,    note: "No check-in bag" },
      { label: "SpiceValue", bagKg: 15, priceDelta: 1050, note: "15kg check-in included" },
      { label: "SpiceFlex",  bagKg: 20, priceDelta: 2200, note: "20kg + date change free" }
    ],
    paidSlabs: [
      { weight: 15, price: 1350, code: "0CC", label: "+15 kg Check-in Bag" },
      { weight: 20, price: 2000, code: "0CD", label: "+20 kg Check-in Bag" }
    ]
  },
  "Air India": {
    includedKg: 25,
    cabinKg: 8,
    fareNote: "25kg Checked Bag Included",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Saver", bagKg: 25, priceDelta: 0,    note: "25kg check-in included" },
      { label: "Economy Value", bagKg: 25, priceDelta: 800,  note: "25kg + seat selection" },
      { label: "Economy Flex",  bagKg: 35, priceDelta: 2500, note: "35kg + lounge + full flex" }
    ],
    paidSlabs: [
      { weight: 5,  price: 700,  code: "0CA", label: "+5 kg top-up" },
      { weight: 10, price: 1300, code: "0CB", label: "+10 kg top-up" },
      { weight: 15, price: 1900, code: "0CC", label: "+15 kg top-up" }
    ]
  },
  // ── Gulf Carriers / LCCs ─────────────────────────────────────────────────
  "Air Arabia": {
    includedKg: 0,
    cabinKg: 7,
    fareNote: "7kg Cabin Only (0kg Checked) — Bare Fare",
    fareNoteColor: "#D97706",
    tiers: [
      { label: "Lite",     bagKg: 0,  priceDelta: 0,    note: "No check-in bag" },
      { label: "Standard", bagKg: 20, priceDelta: 1400, note: "20kg check-in included" },
      { label: "Flexi",    bagKg: 30, priceDelta: 2600, note: "30kg + priority boarding" }
    ],
    paidSlabs: [
      { weight: 20, price: 1600, code: "0CC", label: "+20 kg Check-in Bag" },
      { weight: 30, price: 2800, code: "0CD", label: "+30 kg Check-in Bag" },
      { weight: 40, price: 3800, code: "0CE", label: "+40 kg Check-in Bag" }
    ]
  },
  "flydubai": {
    includedKg: 0,
    cabinKg: 7,
    fareNote: "7kg Cabin Only (0kg Checked) — Economy Lite",
    fareNoteColor: "#D97706",
    tiers: [
      { label: "Economy Lite",  bagKg: 0,  priceDelta: 0,    note: "No check-in bag" },
      { label: "Economy Value", bagKg: 20, priceDelta: 1350, note: "20kg check-in included" },
      { label: "Economy Flex",  bagKg: 30, priceDelta: 2700, note: "30kg + flexible changes" }
    ],
    paidSlabs: [
      { weight: 20, price: 1550, code: "0CC", label: "+20 kg Check-in Bag" },
      { weight: 30, price: 2600, code: "0CD", label: "+30 kg Check-in Bag" }
    ]
  },
  // ── Full-Service Gulf / International ────────────────────────────────────
  "Emirates": {
    includedKg: 30,
    cabinKg: 7,
    fareNote: "30kg Checked Bag Included (Economy Saver)",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Saver", bagKg: 30, priceDelta: 0,    note: "30kg check-in included" },
      { label: "Economy Flex",  bagKg: 35, priceDelta: 3200, note: "35kg + free date change" },
      { label: "Economy Flex+", bagKg: 35, priceDelta: 5500, note: "35kg + lounge + full flex" }
    ],
    paidSlabs: [
      { weight: 5,  price: 1200, code: "0CA", label: "+5 kg top-up (35kg total)" },
      { weight: 15, price: 3000, code: "0CB", label: "+15 kg top-up (45kg total)" },
      { weight: 32, price: 5800, code: "0CC", label: "+1 extra piece (32kg)" }
    ]
  },
  "Qatar Airways": {
    includedKg: 25,
    cabinKg: 7,
    fareNote: "25kg Checked Bag Included (Economy Classic)",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Classic", bagKg: 25, priceDelta: 0,    note: "25kg check-in included" },
      { label: "Economy Comfort", bagKg: 30, priceDelta: 2800, note: "30kg + seat selection" },
      { label: "Economy Flex",    bagKg: 35, priceDelta: 5200, note: "35kg + full flexibility" }
    ],
    paidSlabs: [
      { weight: 5,  price: 1100, code: "0CA", label: "+5 kg top-up" },
      { weight: 15, price: 2800, code: "0CB", label: "+15 kg top-up" },
      { weight: 32, price: 5200, code: "0CC", label: "+1 extra piece (32kg)" }
    ]
  },
  "Etihad": {
    includedKg: 23,
    cabinKg: 7,
    fareNote: "23kg Checked Bag Included (Economy Lite)",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Lite",   bagKg: 23, priceDelta: 0,    note: "1 piece 23kg included" },
      { label: "Economy Smart",  bagKg: 23, priceDelta: 2000, note: "1 piece 23kg + seat" },
      { label: "Economy Flex",   bagKg: 32, priceDelta: 4500, note: "1 piece 32kg + full flex" }
    ],
    paidSlabs: [
      { weight: 23, price: 4200, code: "0CC", label: "+1 extra piece (23kg)" },
      { weight: 32, price: 6500, code: "0CD", label: "+1 extra piece (32kg)" }
    ]
  },
  "Etihad Airways": {
    includedKg: 23,
    cabinKg: 7,
    fareNote: "23kg Checked Bag Included (Economy Lite)",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Lite",  bagKg: 23, priceDelta: 0,    note: "1 piece 23kg included" },
      { label: "Economy Smart", bagKg: 23, priceDelta: 2000, note: "1 piece 23kg + seat" },
      { label: "Economy Flex",  bagKg: 32, priceDelta: 4500, note: "1 piece 32kg + full flex" }
    ],
    paidSlabs: [
      { weight: 23, price: 4200, code: "0CC", label: "+1 extra piece (23kg)" },
      { weight: 32, price: 6500, code: "0CD", label: "+1 extra piece (32kg)" }
    ]
  },
  "Turkish Airlines": {
    includedKg: 20,
    cabinKg: 8,
    fareNote: "20kg Checked Bag Included",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Promo", bagKg: 20, priceDelta: 0,    note: "20kg check-in included" },
      { label: "Economy",       bagKg: 30, priceDelta: 2200, note: "30kg check-in included" },
      { label: "Economy Flex",  bagKg: 30, priceDelta: 4000, note: "30kg + full flexibility" }
    ],
    paidSlabs: [
      { weight: 10, price: 1500, code: "0CA", label: "+10 kg top-up" },
      { weight: 20, price: 2800, code: "0CB", label: "+20 kg top-up" },
      { weight: 32, price: 5000, code: "0CC", label: "+1 extra piece (32kg)" }
    ]
  },
  "Singapore Airlines": {
    includedKg: 30,
    cabinKg: 7,
    fareNote: "30kg Checked Bag Included",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Lite",    bagKg: 25, priceDelta: 0,    note: "25kg check-in included" },
      { label: "Economy Standard",bagKg: 30, priceDelta: 2500, note: "30kg + seat selection" },
      { label: "Economy Flexi",   bagKg: 35, priceDelta: 5000, note: "35kg + full flex + lounge" }
    ],
    paidSlabs: [
      { weight: 5,  price: 1500, code: "0CA", label: "+5 kg top-up" },
      { weight: 10, price: 2800, code: "0CB", label: "+10 kg top-up" },
      { weight: 32, price: 6000, code: "0CC", label: "+1 extra piece (32kg)" }
    ]
  },
  "Lufthansa": {
    includedKg: 23,
    cabinKg: 8,
    fareNote: "1 × 23kg Checked Bag Included",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Light",  bagKg: 23, priceDelta: 0,    note: "1 piece 23kg included" },
      { label: "Economy Classic",bagKg: 23, priceDelta: 3000, note: "1 piece 23kg + seat" },
      { label: "Economy Flex",   bagKg: 23, priceDelta: 6000, note: "1 piece 23kg + full flex + lounge" }
    ],
    paidSlabs: [
      { weight: 23, price: 5500, code: "0CC", label: "+1 extra piece (23kg)" },
      { weight: 32, price: 8000, code: "0CD", label: "+1 extra piece (32kg)" }
    ]
  },
  "British Airways": {
    includedKg: 23,
    cabinKg: 23,
    fareNote: "1 × 23kg Checked Bag Included",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Basic",  bagKg: 23, priceDelta: 0,    note: "1 piece 23kg included" },
      { label: "Plus",   bagKg: 23, priceDelta: 3500, note: "1 piece 23kg + seat + lounge" },
      { label: "Flex",   bagKg: 32, priceDelta: 7000, note: "1 piece 32kg + full flex + lounge" }
    ],
    paidSlabs: [
      { weight: 23, price: 5800, code: "0CC", label: "+1 extra piece (23kg)" },
      { weight: 32, price: 9000, code: "0CD", label: "+1 extra piece (32kg)" }
    ]
  },
  "Gulf Air": {
    includedKg: 25,
    cabinKg: 7,
    fareNote: "25kg Checked Bag Included",
    fareNoteColor: "#059669",
    tiers: [
      { label: "Economy Promo", bagKg: 25, priceDelta: 0,    note: "25kg check-in included" },
      { label: "Economy Value", bagKg: 30, priceDelta: 1800, note: "30kg check-in included" },
      { label: "Economy Flex",  bagKg: 35, priceDelta: 3500, note: "35kg + full flexibility" }
    ],
    paidSlabs: [
      { weight: 10, price: 1200, code: "0CA", label: "+10 kg top-up" },
      { weight: 20, price: 2200, code: "0CB", label: "+20 kg top-up" }
    ]
  }
};

// Default / fallback baggage policy for airlines not listed above
const BAGGAGE_POLICY_DEFAULT = {
  includedKg: 15,
  cabinKg: 7,
  fareNote: "15kg Checked Bag Included",
  fareNoteColor: "#059669",
  tiers: [
    { label: "Economy",      bagKg: 15, priceDelta: 0,    note: "15kg check-in included" },
    { label: "Economy Flex", bagKg: 25, priceDelta: 2000, note: "25kg + free date change" }
  ],
  paidSlabs: [
    { weight: 15, price: 1500, code: "0CC", label: "+15 kg Check-in Bag" },
    { weight: 20, price: 2200, code: "0CD", label: "+20 kg Check-in Bag" },
    { weight: 30, price: 3400, code: "0CE", label: "+30 kg Check-in Bag" }
  ]
};

/**
 * Returns the ATPCO baggage policy for a given airline name.
 * Falls back to BAGGAGE_POLICY_DEFAULT for unlisted carriers.
 */
function getAirlineBaggagePolicy(airlineName) {
  return AIRLINE_BAGGAGE_POLICY[airlineName] || BAGGAGE_POLICY_DEFAULT;
}

/**
 * ═══ TOTAL COST OF TRAVEL (TCOT) ANCILLARY CATALOG ═══
 * Dynamic per-airline pricing for checked baggage, in-flight dining,
 * seat assignments (standard window/aisle vs extra legroom XL), and ticket flexibility.
 *
 * Full-Service Carriers (FSC) like Emirates, Qatar Airways, Singapore Airlines, and Air India
 * include standard meals, 20-30kg checked baggage, and standard seats for ₹0 extra.
 * Low-Cost Carriers (LCC) like IndiGo, Akasa, SpiceJet, Air Arabia, and flydubai unbundle these services.
 */
const AIRLINE_ANCILLARY_CATALOG = {
  "IndiGo": {
    isLcc: true,
    meal: { included: false, price: 450, label: "6E Tiffin Hot Meal" },
    seat: { any: 0, standard: 250, extra_legroom: 650 },
    baggage: { 0: 0, 15: 1200, 25: 2200 },
    flexi: { price: 800, label: "6E Flexi Reschedule" }
  },
  "Akasa Air": {
    isLcc: true,
    meal: { included: false, price: 450, label: "Café Akasa Hot Meal" },
    seat: { any: 0, standard: 250, extra_legroom: 700 },
    baggage: { 0: 0, 15: 1100, 25: 2100 },
    flexi: { price: 850, label: "Akasa Flexi Date Change" }
  },
  "SpiceJet": {
    isLcc: true,
    meal: { included: false, price: 450, label: "SpiceMax Hot Meal" },
    seat: { any: 0, standard: 250, extra_legroom: 650 },
    baggage: { 0: 0, 15: 1250, 25: 2200 },
    flexi: { price: 800, label: "SpiceFlex Date Change" }
  },
  "Air Arabia": {
    isLcc: true,
    meal: { included: false, price: 480, label: "Sky Café Hot Meal" },
    seat: { any: 0, standard: 300, extra_legroom: 900 },
    baggage: { 0: 0, 15: 1400, 25: 2600 },
    flexi: { price: 950, label: "Flexi Reschedule" }
  },
  "flydubai": {
    isLcc: true,
    meal: { included: false, price: 480, label: "Hot In-flight Meal" },
    seat: { any: 0, standard: 300, extra_legroom: 950 },
    baggage: { 0: 0, 15: 1350, 25: 2500 },
    flexi: { price: 900, label: "Flexible Date Change" }
  },
  "Air India": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Maharaja Hot Dining Included" },
    seat: { any: 0, standard: 0, extra_legroom: 850 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 1200, label: "Free Date Change Option" }
  },
  "Emirates": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Multi-Course Gourmet Dining Included" },
    seat: { any: 0, standard: 0, extra_legroom: 1500 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 2500, label: "Economy Flex Date Change" }
  },
  "Qatar Airways": {
    isLcc: false,
    meal: { included: true, price: 0, label: "World-Class Dining Included" },
    seat: { any: 0, standard: 0, extra_legroom: 1400 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 2400, label: "Economy Flex Date Change" }
  },
  "Singapore Airlines": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Chef-Curated Dining Included" },
    seat: { any: 0, standard: 0, extra_legroom: 1600 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 2600, label: "Flexi Rebooking" }
  },
  "Etihad": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Complimentary Hot Meal Included" },
    seat: { any: 0, standard: 0, extra_legroom: 1200 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 2000, label: "Smart Flex Change" }
  },
  "Etihad Airways": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Complimentary Hot Meal Included" },
    seat: { any: 0, standard: 0, extra_legroom: 1200 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 2000, label: "Smart Flex Change" }
  },
  "Vistara": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Gourmet Hot Meal Included" },
    seat: { any: 0, standard: 0, extra_legroom: 850 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 1200, label: "Economy Flex Date Change" }
  },
  "Lufthansa": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Complimentary Hot Dining" },
    seat: { any: 0, standard: 0, extra_legroom: 1500 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 3000, label: "Lufthansa Flex" }
  },
  "British Airways": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Complimentary Dining Included" },
    seat: { any: 0, standard: 0, extra_legroom: 1600 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 3200, label: "Plus Flex Change" }
  },
  "Gulf Air": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Complimentary Falcon Dining" },
    seat: { any: 0, standard: 0, extra_legroom: 1100 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 1800, label: "Economy Value Flex" }
  },
  "Turkish Airlines": {
    isLcc: false,
    meal: { included: true, price: 0, label: "Flying Chef Dining Included" },
    seat: { any: 0, standard: 0, extra_legroom: 1300 },
    baggage: { 0: 0, 15: 0, 25: 0 },
    flexi: { price: 2200, label: "Semi-Flexible Rebooking" }
  }
};

const DEFAULT_LCC_ANCILLARY = {
  isLcc: true,
  meal: { included: false, price: 450, label: "In-Flight Hot Meal" },
  seat: { any: 0, standard: 250, extra_legroom: 750 },
  baggage: { 0: 0, 15: 1200, 25: 2200 },
  flexi: { price: 800, label: "Free Date Change" }
};

const DEFAULT_FSC_ANCILLARY = {
  isLcc: false,
  meal: { included: true, price: 0, label: "Complimentary Meal Included" },
  seat: { any: 0, standard: 0, extra_legroom: 1200 },
  baggage: { 0: 0, 15: 0, 25: 0 },
  flexi: { price: 2000, label: "Flexible Ticket Change" }
};

function getAirlineAncillaryProfile(airlineName) {
  if (!airlineName) return DEFAULT_LCC_ANCILLARY;
  if (AIRLINE_ANCILLARY_CATALOG[airlineName]) return AIRLINE_ANCILLARY_CATALOG[airlineName];
  const norm = String(airlineName).toLowerCase();
  for (const key of Object.keys(AIRLINE_ANCILLARY_CATALOG)) {
    if (norm.includes(key.toLowerCase()) || key.toLowerCase().includes(norm)) {
      return AIRLINE_ANCILLARY_CATALOG[key];
    }
  }
  const bp = typeof getAirlineBaggagePolicy === 'function' ? getAirlineBaggagePolicy(airlineName) : null;
  if (bp && bp.includedKg > 0) {
    return DEFAULT_FSC_ANCILLARY;
  }
  return DEFAULT_LCC_ANCILLARY;
}

function calculateTcotPackagePrice(baseFare, airlineName, packagePrefs) {
  const profile = getAirlineAncillaryProfile(airlineName);
  const prefs = Object.assign({ baggageKg: 15, requireMeal: false, requireSeat: 'any', requireFlexi: false }, packagePrefs);
  
  const bKg = parseInt(prefs.baggageKg, 10) || 0;
  const bagCost = profile.baggage[bKg] !== undefined ? profile.baggage[bKg] : (bKg === 0 ? 0 : (bKg === 25 ? 2200 : 1200));
  const mealCost = prefs.requireMeal ? (profile.meal.included ? 0 : profile.meal.price) : 0;
  const seatCost = profile.seat[prefs.requireSeat] !== undefined ? profile.seat[prefs.requireSeat] : 0;
  const flexiCost = prefs.requireFlexi ? profile.flexi.price : 0;

  const ancillaryTotal = bagCost + mealCost + seatCost + flexiCost;
  const baseNum = Math.round(parseFloat(baseFare) || 0);
  const tcotTotal = baseNum + ancillaryTotal;

  return {
    baseFare: baseNum,
    baggageKg: bKg,
    bagCost: bagCost,
    mealCost: mealCost,
    seatCost: seatCost,
    flexiCost: flexiCost,
    ancillaryTotal: ancillaryTotal,
    tcotTotal: tcotTotal,
    isLcc: profile.isLcc,
    carrierName: airlineName || (profile.isLcc ? 'Low-Cost Carrier' : 'Full-Service Carrier'),
    breakdownSummary: `Base ₹${baseNum.toLocaleString('en-IN')} + ₹${ancillaryTotal.toLocaleString('en-IN')} bundle (${bKg}kg: ₹${bagCost}, Meal: ₹${mealCost}, Seat: ₹${seatCost}, Flex: ₹${flexiCost})`
  };
}

/**
 * ═══ PITFALL #1 SAFEGUARD: MIDNIGHT DEPARTURE DETECTOR ═══
 * Detects if a flight departs in the early morning / red-eye window (00:00 - 03:59).
 * In aviation, these flights have the highest accidental no-show rates because travelers
 * confuse the departure date with "tomorrow night" instead of "tonight".
 *
 * Returns null if daytime/evening, or an object with previous-evening arrival details:
 * {
 *   isMidnight: true,
 *   departureTime: "00:25 AM",
 *   departureHours: 0,
 *   departureDateFormatted: "Thu, Oct 15",
 *   previousDateFormatted: "Wed, Oct 14",
 *   suggestedArrivalTime: "9:25 PM",
 *   suggestedArrivalFull: "9:25 PM (Wed, Oct 14)",
 *   humanWarning: "Departs 00:25 AM on Thu, Oct 15. You must reach the airport on Wed, Oct 14 by 9:25 PM!"
 * }
 */
function getMidnightDepartureInfo(timeStr, dateStr) {
  if (!timeStr) return null;
  const raw = String(timeStr).trim().toUpperCase();

  // Parse hour and minute from strings like "00:25 AM", "12:25 AM", "01:15", "02:40 AM", "2:40", "03:55"
  let hours = -1;
  let minutes = 0;

  const match12 = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/);
  if (match12) {
    hours = parseInt(match12[1], 10);
    minutes = parseInt(match12[2], 10);
    const meridiem = match12[3];
    if (meridiem === 'AM') {
      if (hours === 12) hours = 0;
    } else if (meridiem === 'PM') {
      if (hours < 12) hours += 12;
    }
  }

  // Check if departure falls between 00:00 and 03:59 (4:00 AM cutoff)
  if (hours < 0 || hours >= 4) return null;

  // Compute departure date and day-before date
  let depDate = new Date();
  if (dateStr) {
    const dStr = String(dateStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(dStr)) {
      const parts = dStr.split("-").map(Number);
      depDate = new Date(parts[0], parts[1] - 1, parts[2]);
    } else {
      const parsed = new Date(dateStr);
      if (!isNaN(parsed.getTime())) depDate = parsed;
    }
  }

  const prevDate = new Date(depDate.getFullYear(), depDate.getMonth(), depDate.getDate() - 1);

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const depFmt = `${days[depDate.getDay()]}, ${months[depDate.getMonth()]} ${depDate.getDate()}`;
  const prevFmt = `${days[prevDate.getDay()]}, ${months[prevDate.getMonth()]} ${prevDate.getDate()}`;

  // Check-in arrival is 3 hours prior (e.g. 00:25 -> 21:25 (9:25 PM) on previous evening)
  let arrHours = hours - 3;
  let arrDayFmt = prevFmt;
  if (arrHours < 0) {
    arrHours += 24;
    arrDayFmt = prevFmt;
  } else {
    arrDayFmt = depFmt;
  }

  const arrMeridiem = arrHours >= 12 ? 'PM' : 'AM';
  const arrDisp12 = (arrHours % 12 === 0 ? 12 : arrHours % 12);
  const arrMinStr = minutes < 10 ? '0' + minutes : String(minutes);
  const arrTimeStr = `${arrDisp12}:${arrMinStr} ${arrMeridiem}`;

  return {
    isMidnight: true,
    departureTime: timeStr,
    departureHours: hours,
    departureDateFormatted: depFmt,
    previousDateFormatted: prevFmt,
    suggestedArrivalTime: arrTimeStr,
    suggestedArrivalFull: `${arrTimeStr} (${arrDayFmt})`,
    humanWarning: `Departs ${timeStr} on ${depFmt}. You must reach the airport on ${arrDayFmt} by ${arrTimeStr}!`
  };
}

/**
 * ═══ PITFALL #2 SAFEGUARD: ATOMIC GDS PRE-EXECUTION PRICE VALIDATOR ═══
 * Simulates an atomic Amadeus GDS `/v1/shopping/flight-offers/pricing` validation call
 * before charging customer card token or finalizing ticket issuance.
 *
 * Prevents:
 * 1. Ticketing Time Limit (TTL) expiration mid-flight
 * 2. Race condition price surges (e.g. promo bucket sells out milliseconds before checkout)
 * 3. Card overcharges exceeding the user's authorized budget cap
 *
 * Parameters:
 *  - targetFare: number (User's authorized per-pax cap)
 *  - liveGdsFare: number (Current live price returned by airline API)
 *  - toleranceMode: 'strict_0' | 'flexible_500'
 *
 * Returns:
 * {
 *   allowed: boolean,
 *   driftAmount: number,
 *   maxAllowedDrift: number,
 *   toleranceMode: string,
 *   reason: string,
 *   status: 'PRICE_VERIFIED' | 'PRICE_DRIFT_EXCEEDED' | 'FAVORABLE_DROP',
 *   seatHoldTtlMinutes: 15
 * }
 */
function validateAutoBookPricePreExecution(targetFare, liveGdsFare, toleranceMode = 'strict_0') {
  const maxAllowedDrift = toleranceMode === 'flexible_500' ? 500 : 0;
  const driftAmount = liveGdsFare - targetFare;

  if (driftAmount <= 0) {
    // Fare is at or even below target!
    return {
      allowed: true,
      driftAmount: driftAmount,
      maxAllowedDrift: maxAllowedDrift,
      toleranceMode: toleranceMode,
      status: driftAmount < 0 ? 'FAVORABLE_DROP' : 'PRICE_VERIFIED',
      reason: driftAmount < 0 
        ? `Live GDS fare (₹${liveGdsFare}) dropped below target (₹${targetFare}) by ₹${Math.abs(driftAmount)}. Atomic execution approved.`
        : `Live GDS fare (₹${liveGdsFare}) matches authorized target cap exactly. Atomic execution approved.`,
      seatHoldTtlMinutes: 15
    };
  } else if (driftAmount <= maxAllowedDrift) {
    // Small drift permitted by user's flexible tolerance
    return {
      allowed: true,
      driftAmount: driftAmount,
      maxAllowedDrift: maxAllowedDrift,
      toleranceMode: toleranceMode,
      status: 'PRICE_VERIFIED',
      reason: `Live GDS fare (₹${liveGdsFare}) drifted up by ₹${driftAmount}, within user's flexible tolerance limit of ₹${maxAllowedDrift}. Executing to avoid seat loss.`,
      seatHoldTtlMinutes: 15
    };
  } else {
    // Price jumped beyond allowed tolerance! Protect customer card from unauthorized charge
    return {
      allowed: false,
      driftAmount: driftAmount,
      maxAllowedDrift: maxAllowedDrift,
      toleranceMode: toleranceMode,
      status: 'PRICE_DRIFT_EXCEEDED',
      reason: `Live GDS fare (₹${liveGdsFare}) increased by ₹${driftAmount}, exceeding allowed tolerance limit of ₹${maxAllowedDrift}. Card charge blocked. Seat hold released. Returning to 24/7 background monitor.`,
      seatHoldTtlMinutes: 15
    };
  }
}

// Airport Code & Name Resolver
function resolveAirport(query, fallbackCode) {
  if (!query) return fallbackCode || "DEL";
  const str = query.trim();

  // 1. Check if string contains code in parentheses, e.g. "Mumbai (BOM)" or "(BOM)"
  const codeInParen = str.match(/\(([A-Za-z]{3})\)/);
  if (codeInParen) return codeInParen[1].toUpperCase();

  // 2. Check if string itself is a 3-letter IATA code, e.g. "BOM", "DXB", "JFK"
  if (/^[A-Za-z]{3}$/.test(str)) {
    return str.toUpperCase();
  }

  // 3. Search exact match by code, city, name in OTA_AIRPORTS
  const q = str.toLowerCase();
  const directMatch = OTA_AIRPORTS.find(a => 
    a.code.toLowerCase() === q || 
    a.city.toLowerCase() === q
  );
  if (directMatch) return directMatch.code;

  // 4. Fuzzy search in OTA_AIRPORTS
  const fuzzyMatch = OTA_AIRPORTS.find(a => 
    a.city.toLowerCase().includes(q) || 
    a.name.toLowerCase().includes(q) || 
    a.country.toLowerCase().includes(q)
  );
  if (fuzzyMatch) return fuzzyMatch.code;

  return fallbackCode || "DEL";
}

/**
 * ═══ PITFALL #3 SAFEGUARD: 6-MONTH PASSPORT VALIDITY & INAD LIABILITY ENGINE ═══
 * Under ICAO Annex 9 and destination immigration regulations (UAE GDRFA, Singapore ICA,
 * US CBP, Schengen Border Code), international carriers face statutory fines ($3,500 - $5,000)
 * if they board passengers with < 6 months passport validity.
 */

const INDIAN_AIRPORTS = new Set([
  'DEL', 'BOM', 'BLR', 'MAA', 'HYD', 'CCU', 'COK', 'TRV', 'CNN', 'CCJ',
  'GOI', 'GOX', 'AMD', 'PNQ', 'JAI', 'LKO', 'IXC', 'ATQ', 'PAT', 'BBI',
  'VNS', 'GAU', 'IXE', 'SXR', 'IXB', 'VTZ', 'TRZ', 'CJB', 'NAG', 'IDR'
]);

function isIndianAirport(code) {
  if (!code) return true;
  return INDIAN_AIRPORTS.has(String(code).trim().toUpperCase());
}

function isInternationalRoute(origCode, destCode) {
  const orig = resolveAirport(origCode, 'DEL');
  const dest = resolveAirport(destCode, 'DXB');
  return !isIndianAirport(orig) || !isIndianAirport(dest);
}

/**
 * Validates passport expiration date against a travel date for 6-month compliance.
 * Threshold = travelDate + 180 days (~6 calendar months).
 */
function validatePassportValidity(expiryStr, travelDateStr) {
  if (!expiryStr) {
    return {
      isValid: false,
      isExpired: false,
      status: 'MISSING',
      warning: 'Passport expiry date required for international travel.'
    };
  }

  let expDate = null;
  const raw = String(expiryStr).trim();

  // Support YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    expDate = new Date(raw + "T00:00:00");
  } else if (/^\d{2}\/\d{2}$/.test(raw)) {
    // MM/YY format (e.g. 12/28 -> 2028-12-31)
    const [mm, yy] = raw.split("/").map(Number);
    const fullYear = 2000 + yy;
    expDate = new Date(fullYear, mm, 0); // last day of month
  } else if (/^\d{2}\/\d{4}$/.test(raw)) {
    // MM/YYYY format
    const [mm, yyyy] = raw.split("/").map(Number);
    expDate = new Date(yyyy, mm, 0);
  } else {
    expDate = new Date(raw);
  }

  if (!expDate || isNaN(expDate.getTime())) {
    return {
      isValid: false,
      isExpired: false,
      status: 'INVALID_FORMAT',
      warning: 'Please enter a valid passport expiry date (YYYY-MM-DD or MM/YY).'
    };
  }

  const travelDate = travelDateStr ? new Date(travelDateStr + "T00:00:00") : new Date();
  const safeTravelTime = isNaN(travelDate.getTime()) ? Date.now() : travelDate.getTime();

  // Threshold: 180 days (~6 months) after travel date
  const minRequiredTime = safeTravelTime + (180 * 24 * 60 * 60 * 1000);
  const minRequiredDate = new Date(minRequiredTime);

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const expFormatted = `${months[expDate.getMonth()]} ${expDate.getDate()}, ${expDate.getFullYear()}`;
  const reqFormatted = `${months[minRequiredDate.getMonth()]} ${minRequiredDate.getDate()}, ${minRequiredDate.getFullYear()}`;

  const isExpired = expDate.getTime() <= safeTravelTime;
  const daysDiff = Math.ceil((expDate.getTime() - safeTravelTime) / (1000 * 60 * 60 * 24));

  if (isExpired) {
    return {
      isValid: false,
      isExpired: true,
      status: 'EXPIRED',
      expiryDateFormatted: expFormatted,
      requiredExpiryFormatted: reqFormatted,
      daysRemainingFromTravel: daysDiff,
      warning: `Passport EXPIRED on ${expFormatted}. Destination immigration will refuse boarding.`
    };
  }

  if (expDate.getTime() < minRequiredTime) {
    return {
      isValid: false,
      isExpired: false,
      status: 'INAD_RISK',
      expiryDateFormatted: expFormatted,
      requiredExpiryFormatted: reqFormatted,
      daysRemainingFromTravel: daysDiff,
      warning: `INAD Risk: Passport expires ${expFormatted} (${daysDiff} days from travel). Destination immigration mandates validity until at least ${reqFormatted} (6 months). Boarding will be denied at gate under ICAO Annex 9!`
    };
  }

  return {
    isValid: true,
    isExpired: false,
    status: 'COMPLIANT',
    expiryDateFormatted: expFormatted,
    requiredExpiryFormatted: reqFormatted,
    daysRemainingFromTravel: daysDiff,
    warning: null
  };
}

/**
 * Checks passport validity for the 24/7 Price Alert & Auto-Book modal
 */
function checkAlertPassportInad() {
  const orig = FlyvisOtaState.route?.origCode || 'DEL';
  const dest = FlyvisOtaState.route?.destCode || 'DXB';
  const travelDate = FlyvisOtaState.route?.departureDate || '2026-10-28';
  const isIntl = isInternationalRoute(orig, dest);

  const expInput = document.getElementById("alert-traveler-passport-exp");
  const expWrap = document.getElementById("alert-passport-exp-wrap");
  const badge = document.getElementById("alert-inad-badge");
  const warning = document.getElementById("alert-inad-warning");
  const docLbl = document.getElementById("alert-lbl-doc-num");
  const passportExpCol = document.getElementById("alert-passport-exp-col");
  const passportGridRow = document.getElementById("alert-passport-grid-row");

  if (!isIntl) {
    // Domestic flight — passport not required
    if (docLbl) docLbl.textContent = "National ID / Aadhaar / Voter ID";
    if (passportExpCol) passportExpCol.style.display = "none";
    if (passportGridRow) passportGridRow.style.gridTemplateColumns = "1fr";
    if (badge) {
      badge.style.backgroundColor = "#F0FDFA";
      badge.style.borderColor = "#99F6E4";
      badge.style.color = "#0F766E";
      badge.innerHTML = "Domestic Govt Photo ID (No Passport Required)";
    }
    if (warning) warning.style.display = "none";
    return;
  }

  // International flight — passport required
  if (passportExpCol) passportExpCol.style.display = "block";
  if (passportGridRow) passportGridRow.style.gridTemplateColumns = "1fr 1fr";
  if (docLbl) docLbl.textContent = "Passport Number (International)";
  const expVal = expInput ? expInput.value : "";
  const result = validatePassportValidity(expVal, travelDate);

  if (result.isValid) {
    if (badge) {
      badge.style.backgroundColor = "#DCFCE7";
      badge.style.borderColor = "#BBF7D0";
      badge.style.color = "#166534";
      badge.innerHTML = `6M Valid through ${result.expiryDateFormatted}`;
    }
    if (warning) warning.style.display = "none";
  } else if (result.status === 'INAD_RISK' || result.status === 'EXPIRED') {
    if (badge) {
      badge.style.backgroundColor = "#FEE2E2";
      badge.style.borderColor = "#FECACA";
      badge.style.color = "#991B1B";
      badge.innerHTML = `${result.status === 'EXPIRED' ? 'EXPIRED PASSPORT' : 'INAD RISK (< 6 Mos)'}`;
    }
    if (warning) {
      warning.style.display = "block";
      warning.innerHTML = `<strong>Boarding Refusal Risk (INAD):</strong> ${result.warning} Ensure you renew your passport before departure.`;
    }
  } else {
    if (badge) {
      badge.style.backgroundColor = "#FEF3C7";
      badge.style.borderColor = "#ffe38f";
      badge.style.color = "#92400E";
      badge.innerHTML = "Enter Passport Expiry";
    }
    if (warning) warning.style.display = "none";
  }
}

/**
 * ═══ PITFALL #4 SAFEGUARD: SELF-TRANSFER DISRUPTION & CONNECTION SAFETY ENGINE ═══
 * Evaluates connection safety against real-world Minimum Connection Time (MCT) standards.
 * On separate-ticket self-transfers (virtual interlining):
 * - Domestic-to-domestic requires >= 150 mins (2.5h) for baggage reclaim & re-check-in.
 * - Domestic-to-international or inter-terminal requires >= 210 mins (3.5h) for landside transit,
 *   baggage reclaim, re-drop, immigration & boarding gate clearance.
 */
function evaluateConnectionSafety(flight, origCode, destCode) {
  if (!flight) return null;
  const stopsStr = (flight.stops || "nonstop").toLowerCase();
  const isNonstop = stopsStr.includes("nonstop") || stopsStr.includes("direct") || stopsStr === "0";

  if (isNonstop) {
    return {
      isNonstop: true,
      isSelfTransfer: false,
      isSafe: true,
      transferType: 'DIRECT_NONSTOP',
      layoverMinutes: 0,
      minRequiredMins: 0,
      badgeText: 'Nonstop (Direct)',
      badgeClass: 'safe',
      warning: null
    };
  }

  const isSelfTransfer = !!(flight.isSelfTransfer || (flight.name && flight.name.includes("+")) || (flight.flightNum && flight.flightNum.includes("/")));
  let layoverMinutes = flight.layoverMinutes;
  if (!layoverMinutes && flight.layoverDuration) {
    layoverMinutes = parseDurationToMinutes(flight.layoverDuration);
  }
  if (!layoverMinutes) {
    layoverMinutes = 120;
  }

  const isInterTerminal = !!flight.isInterTerminal;
  const isIntl = isInternationalRoute(origCode, destCode);

  if (!isSelfTransfer) {
    // Protected Interline / Single-Airline Connection (e.g. Qatar Airways via DOH, Emirates via DXB)
    const minInterlineMins = isIntl ? 75 : 50;
    const isSafe = layoverMinutes >= minInterlineMins;
    return {
      isNonstop: false,
      isSelfTransfer: false,
      isSafe: isSafe,
      transferType: 'PROTECTED_INTERLINE',
      layoverMinutes: layoverMinutes,
      minRequiredMins: minInterlineMins,
      badgeText: 'Protected Interline Ticket',
      badgeClass: 'safe',
      warning: isSafe ? null : `Tight interline layover (${layoverMinutes}m). Airline will rebook if delayed, but connection is brisk.`
    };
  }

  // Self-Transfer (Separate Tickets / Virtual Interlining)
  const minRequired = (isIntl || isInterTerminal) ? 210 : 150; // 3.5h vs 2.5h
  const isSafe = layoverMinutes >= minRequired;

  if (isSafe) {
    return {
      isNonstop: false,
      isSelfTransfer: true,
      isSafe: true,
      transferType: 'SAFE_SELF_TRANSFER',
      layoverMinutes: layoverMinutes,
      minRequiredMins: minRequired,
      badgeText: `Self-Transfer (${Math.floor(layoverMinutes / 60)}h ${layoverMinutes % 60}m Layover — Re-check Bags)`,
      badgeClass: 'warning',
      warning: `Self-Transfer Connection: Separate tickets. You must reclaim baggage at ${flight.layoverAirport || 'transit city'}, transfer terminals if applicable, and re-check bags. Layover of ${Math.floor(layoverMinutes / 60)}h ${layoverMinutes % 60}m meets safe buffer (>= ${minRequired / 60}h).`
    };
  } else {
    return {
      isNonstop: false,
      isSelfTransfer: true,
      isSafe: false,
      transferType: 'RISKY_SELF_TRANSFER',
      layoverMinutes: layoverMinutes,
      minRequiredMins: minRequired,
      badgeText: `High-Risk Self-Transfer (${layoverMinutes}m Layover — Zero Protection)`,
      badgeClass: 'danger',
      warning: `High-Risk Unprotected Connection: Only ${layoverMinutes} mins layover at ${flight.layoverAirport || 'transit city'}! Under separate contracts of carriage, if Flight 1 is delayed, Airline 2 marks you as a No-Show with 100% loss of fare. Baggage is NOT through-checked and must be re-checked landside. Safe MCT requires at least ${minRequired / 60} hours.`
    };
  }
}

// Initialization on DOM Load
document.addEventListener("DOMContentLoaded", () => {
  // URL Parameter Handling (e.g. ?orig=BOM&dest=GOI&date=2026-09-22)
  const urlParams = new URLSearchParams(window.location.search);
  const paramOrig = urlParams.get("orig") || urlParams.get("from") || urlParams.get("source");
  const paramDest = urlParams.get("dest") || urlParams.get("to") || urlParams.get("destination");
  const paramDate = urlParams.get("date") || urlParams.get("depDate");

  if (paramOrig) {
    const code = resolveAirport(paramOrig, "DEL");
    const a = OTA_AIRPORTS.find(x => x.code === code);
    const origInput = document.getElementById("ota-orig-input");
    const origHidden = document.getElementById("ota-orig-code");
    if (origHidden) origHidden.value = code;
    if (origInput) origInput.value = a ? a.city : code;
    FlyvisOtaState.route.origCode = code;
    FlyvisOtaState.route.origName = a ? a.city : code;
  }

  if (paramDest) {
    const code = resolveAirport(paramDest, "DXB");
    const a = OTA_AIRPORTS.find(x => x.code === code);
    const destInput = document.getElementById("ota-dest-input");
    const destHidden = document.getElementById("ota-dest-code");
    if (destHidden) destHidden.value = code;
    if (destInput) destInput.value = a ? a.city : code;
    FlyvisOtaState.route.destCode = code;
    FlyvisOtaState.route.destName = a ? a.city : code;
  }

  if (paramDate) {
    const depInput = document.getElementById("ota-departure-date");
    if (depInput) depInput.value = paramDate;
    FlyvisOtaState.route.departureDate = paramDate;
  }

  const paramStep = urlParams.get("step");
  if (paramStep) {
    setTimeout(() => {
      if (typeof goToFunnelStep === "function") {
        goToFunnelStep(isNaN(paramStep) ? paramStep : parseInt(paramStep, 10));
      }
      const paramSlot = urlParams.get("slot");
      if (paramSlot) {
        setTimeout(() => {
          const slotBtn = document.getElementById(`nomadiq-dep-${paramSlot}`);
          if (slotBtn) slotBtn.click();
        }, 200);
      }
      if (urlParams.get("unlock") === "all") {
        setTimeout(() => {
          if (window.NomadiqPrefStepper) {
            NomadiqPrefStepper.unlockStep(1);
            NomadiqPrefStepper.unlockStep(2);
            NomadiqPrefStepper.unlockStep(3);
            NomadiqPrefStepper.unlockStep(4);
          }
        }, 400);
      }
    }, 200);
  }

  initDatePresets();
  executeOtaFlightSearch();
});


/**
 * Autocomplete Airport Dropdowns
 */
function handleAirportSearch(query, type) {
  const dropdown = document.getElementById(`${type}-airport-dropdown`);
  if (!dropdown) return;

  let q = (query || "").trim().toLowerCase().replace(/[()]/g, "");
  let matches = [];

  if (!q || q.length < 2) {
    matches = OTA_AIRPORTS.slice(0, 10);
  } else {
    const tokens = q.split(" ").filter(t => t.length > 0);
    matches = OTA_AIRPORTS.filter(a => {
      const full = `${a.city} ${a.code} ${a.name} ${a.country}`.toLowerCase();
      return tokens.every(tok => full.includes(tok));
    });
  }

  if (matches.length === 0) {
    dropdown.innerHTML = `<div style="padding:12px; text-align:center; color:#64748B; font-size:12px;">No airports found</div>`;
    dropdown.style.display = "block";
    return;
  }

  dropdown.innerHTML = matches.map(a => `
    <div class="airport-item" onclick="selectOtaAirport('${a.code}', '${a.city}', '${type}')">
      <div class="airport-item-code">${a.code}</div>
      <div style="flex:1;">
        <div class="airport-item-city">${a.city} <span style="font-size:11px; font-weight:500; color:#64748B;">• ${a.country}</span></div>
        <div class="airport-item-name">${a.name}</div>
      </div>
    </div>
  `).join("");

  dropdown.style.display = "block";
}

function selectOtaAirport(code, city, type) {
  const input = document.getElementById(`ota-${type}-input`);
  const hidden = document.getElementById(`ota-${type}-code`);
  const dropdown = document.getElementById(`${type}-airport-dropdown`);
  const badge = document.getElementById(`ota-${type}-code-badge`);
  const subname = document.getElementById(`ota-${type}-subname`);

  const airportObj = (typeof OTA_AIRPORTS !== 'undefined' ? OTA_AIRPORTS : []).find(x => x.code === code);
  const fullName = airportObj ? airportObj.name : `${city} Airport`;

  if (input) input.value = city;
  if (hidden) hidden.value = code;
  if (badge) badge.textContent = code;
  if (subname) subname.textContent = fullName;
  if (dropdown) dropdown.style.display = "none";

  if (type === "orig") {
    FlyvisOtaState.route.origCode = code;
    FlyvisOtaState.route.origName = city;
  } else {
    FlyvisOtaState.route.destCode = code;
    FlyvisOtaState.route.destName = city;
  }

  // Immediately re-run search for updated route
  executeOtaFlightSearch();
}

function swapOtaRoute() {
  const origInput = document.getElementById("ota-orig-input");
  const origCode = document.getElementById("ota-orig-code");
  const origBadge = document.getElementById("ota-orig-code-badge");
  const origSub = document.getElementById("ota-orig-subname");

  const destInput = document.getElementById("ota-dest-input");
  const destCode = document.getElementById("ota-dest-code");
  const destBadge = document.getElementById("ota-dest-code-badge");
  const destSub = document.getElementById("ota-dest-subname");

  const tempVal = origInput ? origInput.value : "";
  const tempCode = origCode ? origCode.value : "";
  const tempBadge = origBadge ? origBadge.textContent : "";
  const tempSub = origSub ? origSub.textContent : "";

  if (origInput && destInput) origInput.value = destInput.value;
  if (origCode && destCode) origCode.value = destCode.value;
  if (origBadge && destBadge) origBadge.textContent = destBadge.textContent;
  if (origSub && destSub) origSub.textContent = destSub.textContent;

  if (destInput) destInput.value = tempVal;
  if (destCode) destCode.value = tempCode;
  if (destBadge) destBadge.textContent = tempBadge;
  if (destSub) destSub.textContent = tempSub;

  FlyvisOtaState.route.origCode = origCode ? origCode.value : "";
  FlyvisOtaState.route.destCode = destCode ? destCode.value : "";
  FlyvisOtaState.route.origName = origInput ? origInput.value.replace(/\s*\([A-Z]{3}\)/, "").trim() : "";
  FlyvisOtaState.route.destName = destInput ? destInput.value.replace(/\s*\([A-Z]{3}\)/, "").trim() : "";

  executeOtaFlightSearch();
}

// Global UI State for Custom Components
const FlyvisCustomUIState = {
  passengers: { adults: 1, children: 0, infants: 0 },
  calendar: {
    activeMode: "departure", // 'departure' | 'return'
    currentYear: 2026,
    currentMonth: 9, // October (0-indexed)
    departureDate: "2026-10-25",
    returnDate: ""
  }
};
if (typeof window !== 'undefined') {
  window.FlyvisCustomUIState = FlyvisCustomUIState;
  window.FlyvisOtaState = FlyvisOtaState;
}

/**
 * Custom Dropdowns Controller (Trip Type, Cabin, Travelers, Sort)
 */
/* If a pop-up opens below the visible screen (or under the phone tab bar), scroll just enough to show it. 24 Nov 2026. */
function fvRevealPopover(el) {
  if (!el) return;
  const reveal = () => {
    try {
      if (el.style.display === "none") return;
      const r = el.getBoundingClientRect();
      const bar = document.getElementById("fv-tabbar");
      const barTop = (bar && getComputedStyle(bar).display !== "none") ? bar.getBoundingClientRect().top : window.innerHeight;
      const limit = Math.min(window.innerHeight, barTop) - 12;
      const bottom = r.top + Math.max(r.height, el.offsetHeight); // full height, even while it animates in
      if (bottom <= limit) return;
      const by = Math.max(0, Math.min(bottom - limit, r.top - 90));
      if (by > 0) window.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } catch (e) {}
  };
  // Check again once it has finished drawing (the calendar grows after it first appears).
  requestAnimationFrame(reveal);
  setTimeout(reveal, 450);
}

function toggleFvDropdown(name, event) {
  if (event) event.stopPropagation();
  const menu = document.getElementById(`menu-${name}`);
  const btn = document.getElementById(`btn-${name}`);
  if (!menu) return;

  const isOpen = menu.style.display === "block";
  closeAllFvDropdowns();

  if (!isOpen) {
    menu.style.display = "block";
    if (btn) btn.classList.add("open");
    fvRevealPopover(menu);
  }
}

function closeAllFvDropdowns() {
  document.querySelectorAll(".fv-dropdown-menu").forEach(m => m.style.display = "none");
  document.querySelectorAll(".fv-dropdown-trigger, .fv-sort-trigger").forEach(b => b.classList.remove("open"));
  const cal = document.getElementById("flyvis-calendar-popover");
  if (cal) cal.style.display = "none";
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".fv-custom-dropdown") && !e.target.closest(".ota-input-box") && !e.target.closest(".fv-calendar-popover")) {
    closeAllFvDropdowns();
  }
  if (!e.target.closest(".search-field-box")) {
    document.querySelectorAll(".airport-dropdown-menu").forEach(d => d.style.display = "none");
  }
});

function selectOpt4TripType(val, btnEl) {
  document.querySelectorAll(".opt4-tab-btn").forEach(b => b.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");

  const label = val === "roundtrip" ? "Round-trip" : (val === "multicity" ? "Multi-city" : "One-way");
  selectFvTripType(val === "multicity" ? "oneway" : val, label);
  if (val === "multicity") {
    alert("Multi-city route hedging is in preview. Monitoring your primary route leg.");
  }
}

function selectFvTripType(val, label) {
  // Flyvo sells one-way trips only (Zaid, 10 Nov 2026): round-trip is hidden and never switched on.
  if (val !== "oneway") { val = "oneway"; label = "One-way"; }
  FlyvisOtaState.route.tripType = val;
  const labelEl = document.getElementById("label-trip-type");
  if (labelEl) labelEl.textContent = label;

  document.querySelectorAll("#menu-trip-type .fv-dropdown-item").forEach(item => {
    item.classList.toggle("selected", item.getAttribute("data-val") === val);
  });

  const retBox = document.getElementById("ota-return-box");
  const retDisplay = document.getElementById("ota-ret-display");
  const retInput = document.getElementById("ota-return-date");

  const pillsRow = document.getElementById("nomadiq-pills-row");

  if (val === "roundtrip") {
    if (retBox) {
      retBox.style.display = "block";
      retBox.style.opacity = "1";
    }
    if (pillsRow) pillsRow.classList.add("is-roundtrip");
    if (retDisplay) {
      if (!FlyvisCustomUIState.calendar.returnDate) {
        const d = new Date(FlyvisOtaState.route.departureDate || "2026-09-17");
        d.setDate(d.getDate() + 7);
        const retIso = d.toISOString().split("T")[0];
        FlyvisCustomUIState.calendar.returnDate = retIso;
        if (retInput) retInput.value = retIso;
        retDisplay.textContent = formatDisplayDateWithDay(retIso);
        retDisplay.style.color = "var(--fv-navy)";
      }
    }
  } else {
    if (retBox) {
      retBox.style.display = "none";
      retBox.style.opacity = "0.5";
    }
    if (pillsRow) pillsRow.classList.remove("is-roundtrip");
    if (retDisplay) {
      retDisplay.textContent = "+ Add Return";
      retDisplay.style.color = "var(--fv-muted)";
      FlyvisCustomUIState.calendar.returnDate = "";
      if (retInput) retInput.value = "";
    }
  }

  closeAllFvDropdowns();
}

function selectFvCabin(val, label) {
  FlyvisOtaState.route.cabinClass = val;
  const labelEl = document.getElementById("label-cabin");
  if (labelEl) labelEl.textContent = label;

  document.querySelectorAll("#menu-cabin .fv-dropdown-item").forEach(item => {
    item.classList.toggle("selected", item.getAttribute("data-val") === val);
  });

  closeAllFvDropdowns();
  executeOtaFlightSearch();
}

function selectFvSort(val, label) {
  FlyvisOtaState.sortBy = val;
  const labelEl = document.getElementById("label-sort");
  const hiddenInput = document.getElementById("ota-sort-by");
  if (labelEl) labelEl.textContent = label.replace(/^[^\w]+/, '');
  if (hiddenInput) hiddenInput.value = val;

  document.querySelectorAll("#menu-sort .fv-dropdown-item").forEach(item => {
    item.classList.toggle("selected", item.getAttribute("data-val") === val);
  });

  closeAllFvDropdowns();
  sortAndRenderFlights(val);
}

/* The party picker. Rules (TripJack's): 1-9 adults; adults + children at most 9 (they need seats); every infant sits on
   an adult's lap, so infants can't outnumber adults. Changing adults moves children / infants down to fit. */
function fvFitParty(P, changed) {
  P.adults = Math.max(1, Math.min(9, P.adults | 0));
  P.children = Math.max(0, P.children | 0);
  P.infants = Math.max(0, P.infants | 0);
  if (changed === "children") P.children = Math.min(P.children, 9 - P.adults);
  P.children = Math.min(P.children, 9 - P.adults);
  P.infants = Math.min(P.infants, P.adults);
  return P;
}

function stepPassenger(type, delta) {
  const P = FlyvisCustomUIState.passengers;
  P[type] = (P[type] || 0) + delta;
  fvFitParty(P, type);

  ["adults", "children", "infants"].forEach(t => {
    const countEl = document.getElementById(`count-${t}`);
    if (countEl) countEl.textContent = P[t];
    const minusBtn = document.getElementById(`btn-step-minus-${t}`);
    if (minusBtn) minusBtn.disabled = (t === "adults" && P[t] === 1) || (t !== "adults" && P[t] === 0);
  });
  FlyvisOtaState.route.pax = { adults: P.adults, children: P.children, infants: P.infants };

  const total = FlyvisCustomUIState.passengers.adults + FlyvisCustomUIState.passengers.children + FlyvisCustomUIState.passengers.infants;
  FlyvisOtaState.route.travelers = total;

  const labelEl = document.getElementById("label-travelers");
  if (labelEl) {
    labelEl.textContent = total === 1 ? "1 Passenger" : `${total} Passengers`;
  }

  applyFilters();
}

/**
 * Custom Interactive Calendar Engine
 */
function formatDisplayDateWithDay(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

function openFvCalendar(mode, event) {
  if (event) event.stopPropagation();
  closeAllFvDropdowns();

  FlyvisCustomUIState.calendar.activeMode = mode;
  const targetDateStr = mode === "departure" 
    ? (FlyvisOtaState.route.departureDate || "2026-09-17") 
    : (FlyvisCustomUIState.calendar.returnDate || "2026-09-24");

  const targetDate = new Date(targetDateStr);
  if (!isNaN(targetDate.getTime())) {
    FlyvisCustomUIState.calendar.currentYear = targetDate.getFullYear();
    FlyvisCustomUIState.calendar.currentMonth = targetDate.getMonth();
  }

  renderCalendarGrid();

  const cal = document.getElementById("flyvis-calendar-popover");
  const triggerBox = document.getElementById(mode === "departure" ? "ota-dep-box" : "ota-return-box");
  if (cal && triggerBox) {
    cal.style.display = "block";
    const leftOffset = triggerBox.offsetLeft;
    cal.style.left = `${Math.max(0, leftOffset)}px`;
    fvRevealPopover(cal);
  }
}

function changeCalendarMonth(delta) {
  let m = FlyvisCustomUIState.calendar.currentMonth + delta;
  let y = FlyvisCustomUIState.calendar.currentYear;
  if (m > 11) { m = 0; y++; }
  if (m < 0) { m = 11; y--; }

  // Prevent navigating to months before the current real month
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const curYear = today.getFullYear();
  const curMonth = today.getMonth();
  if (y < curYear || (y === curYear && m < curMonth)) {
    return;
  }

  FlyvisCustomUIState.calendar.currentMonth = m;
  FlyvisCustomUIState.calendar.currentYear = y;
  renderCalendarGrid();
}

function renderCalendarGrid() {
  const y = FlyvisCustomUIState.calendar.currentYear;
  const m = FlyvisCustomUIState.calendar.currentMonth;
  const grid = document.getElementById("cal-days-grid");
  const title = document.getElementById("cal-month-title");
  if (!grid || !title) return;

  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  title.textContent = `${monthNames[m]} ${y}`;

  const firstDayIndex = new Date(y, m, 1).getDay();
  const totalDays = new Date(y, m + 1, 0).getDate();

  const activeDate = FlyvisCustomUIState.calendar.activeMode === "departure" 
    ? FlyvisOtaState.route.departureDate 
    : FlyvisCustomUIState.calendar.returnDate;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let html = "";

  // Leading empty cells
  for (let i = 0; i < firstDayIndex; i++) {
    html += `<div class="fv-cal-day-cell disabled" style="opacity:0.18; pointer-events:none;"></div>`;
  }

  // Days of current month
  for (let day = 1; day <= totalDays; day++) {
    const mm = String(m + 1).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    const dateIso = `${y}-${mm}-${dd}`;
    const cellDate = new Date(y, m, day);
    cellDate.setHours(0, 0, 0, 0);
    const isPast = cellDate < today;
    const isSelected = dateIso === activeDate;

    if (isPast) {
      html += `
        <div class="fv-cal-day-cell disabled" style="opacity:0.25; cursor:not-allowed; pointer-events:none; text-decoration:line-through; color:#94A3B8;">
          <span>${day}</span>
        </div>
      `;
    } else {
      html += `
        <div class="fv-cal-day-cell ${isSelected ? 'selected' : ''}" onclick="selectCalendarDate('${dateIso}')">
          <span>${day}</span>
        </div>
      `;
    }
  }

  grid.innerHTML = html;
}

function selectCalendarDate(dateIso) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const picked = new Date(dateIso + 'T00:00:00');
  if (picked < today) {
    return; // Strictly reject past dates
  }

  const mode = FlyvisCustomUIState.calendar.activeMode;
  if (mode === "departure") {
    FlyvisOtaState.route.departureDate = dateIso;
    FlyvisCustomUIState.calendar.departureDate = dateIso;
    const depDisplay = document.getElementById("ota-dep-display");
    const depHidden = document.getElementById("ota-departure-date");
    if (depDisplay) depDisplay.textContent = formatDisplayDateWithDay(dateIso);
    if (depHidden) depHidden.value = dateIso;

    closeAllFvDropdowns();
    executeOtaFlightSearch();
  } else {
    // For return date, cannot be earlier than departure
    const depIso = FlyvisOtaState.route.departureDate;
    if (depIso && picked < new Date(depIso + 'T00:00:00')) {
      alert("Return date cannot be earlier than departure date.");
      return;
    }
    FlyvisCustomUIState.calendar.returnDate = dateIso;
    const retDisplay = document.getElementById("ota-ret-display");
    const retHidden = document.getElementById("ota-return-date");
    if (retDisplay) {
      retDisplay.textContent = formatDisplayDateWithDay(dateIso);
      retDisplay.style.color = "var(--fv-navy)";
    }
    if (retHidden) retHidden.value = dateIso;

    // One-way only (Zaid, 10 Nov 2026): a return date is never used
    selectFvTripType("oneway", "One-way");
    closeAllFvDropdowns();
    executeOtaFlightSearch();
  }
}

function selectCalendarPreset(preset) {
  const base = new Date();
  if (preset === "weekend") {
    const day = base.getDay();
    const diff = (6 - day + 7) % 7 || 7; // next Saturday
    base.setDate(base.getDate() + diff);
  } else if (typeof preset === "number") {
    base.setDate(base.getDate() + preset);
  }

  const iso = base.toISOString().split("T")[0];
  selectCalendarDate(iso);
}

function initDatePresets() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let depIso = FlyvisOtaState.route.departureDate;
  if (!depIso || new Date(depIso + 'T00:00:00') < today) {
    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 25);
    const yyyy = defaultDate.getFullYear();
    const mm = String(defaultDate.getMonth() + 1).padStart(2, '0');
    const dd = String(defaultDate.getDate()).padStart(2, '0');
    depIso = `${yyyy}-${mm}-${dd}`;
    FlyvisOtaState.route.departureDate = depIso;
  }

  const depDisplay = document.getElementById("ota-dep-display");
  const depHidden = document.getElementById("ota-departure-date");
  if (depDisplay) depDisplay.textContent = formatDisplayDateWithDay(depIso);
  if (depHidden) depHidden.value = depIso;
}

/**
 * Main Flight Search Execution (Live Scraper Query)
 */
async function executeOtaFlightSearch() {
  const origInput = document.getElementById("ota-orig-input");
  const destInput = document.getElementById("ota-dest-input");
  const origHidden = document.getElementById("ota-orig-code");
  const destHidden = document.getElementById("ota-dest-code");

  let origCode = resolveAirport(origInput ? origInput.value : null, origHidden?.value || "DEL");
  let destCode = resolveAirport(destInput ? destInput.value : null, destHidden?.value || "DXB");
  const depDate = document.getElementById("ota-departure-date")?.value || FlyvisOtaState.route.departureDate || "2026-10-25";

  // Prevent identical origin and destination
  if (origCode === destCode) {
    destCode = origCode === "DXB" ? "DEL" : "DXB";
  }

  // Sync hidden fields and input displays
  if (origHidden) origHidden.value = origCode;
  if (destHidden) destHidden.value = destCode;

  const origObj = OTA_AIRPORTS.find(a => a.code === origCode);
  const destObj = OTA_AIRPORTS.find(a => a.code === destCode);
  const origName = origObj ? origObj.city : origCode;
  const destName = destObj ? destObj.city : destCode;

  if (origInput && origObj && !origInput.value.includes(`(${origCode})`)) {
    origInput.value = `${origObj.city} (${origCode})`;
  }
  if (destInput && destObj && !destInput.value.includes(`(${destCode})`)) {
    destInput.value = `${destObj.city} (${destCode})`;
  }

  const origBadge = document.getElementById("ota-orig-code-badge");
  const destBadge = document.getElementById("ota-dest-code-badge");
  const origSub = document.getElementById("ota-orig-subname");
  const destSub = document.getElementById("ota-dest-subname");
  if (origBadge) origBadge.textContent = origCode;
  if (destBadge) destBadge.textContent = destCode;
  if (origSub && origObj) origSub.textContent = origObj.name;
  if (destSub && destObj) destSub.textContent = destObj.name;

  FlyvisOtaState.route.origCode = origCode;
  FlyvisOtaState.route.destCode = destCode;
  FlyvisOtaState.route.origName = origName;
  FlyvisOtaState.route.destName = destName;
  FlyvisOtaState.route.departureDate = depDate;

  // Show Radar Scanner Overlay only if legacy results list is in the DOM
  const hasLegacyResultsList = !!document.getElementById("ota-flight-results-list");
  const scanner = document.getElementById("ota-scanner-overlay");
  if (scanner && hasLegacyResultsList) scanner.style.display = "flex";

  const counterEl = document.getElementById("ota-results-counter");
  if (counterEl) counterEl.textContent = `Searching live flights for ${origCode} → ${destCode}...`;

  try {
    // TripJack fares (saved per route + date and shared by every customer); see js/fv-fares.js
    const result = await window.FlyvisFares.search(origCode, destCode, depDate, { pax: window.FlyvisPax.current() });
    if (result.ok && result.flights.length > 0) {
      FlyvisOtaState.liveFaresUnavailable = null;
      FlyvisOtaState.rawFlights = result.flights;
    } else {
      FlyvisOtaState.rawFlights = markLiveFaresUnavailable(origCode, destCode, depDate);
    }
  } catch (err) {
    console.warn("Live scraper fallback notice:", err);
    FlyvisOtaState.rawFlights = markLiveFaresUnavailable(origCode, destCode, depDate);
  }

  // Hide scanner
  setTimeout(() => {
    if (scanner && hasLegacyResultsList) scanner.style.display = "none";
    render7DayDateStrip();
    renderAirlinesFilter();
    updateFilterFares();
    applyFilters();
    updateAiAdviceBanner();
  }, 400);
}

/**
 * 7-Day Date Carousel Strip (Route & Date-Calibrated Pricing)
 */
function render7DayDateStrip() {
  const strip = document.getElementById("ota-7day-date-strip");
  if (!strip) return;

  const centerDate = new Date(FlyvisOtaState.route.departureDate);
  const basePrice = getLowestBaseFare();

  let html = "";
  for (let offset = -3; offset <= 3; offset++) {
    const d = new Date(centerDate);
    d.setDate(d.getDate() + offset);
    const dateStr = d.toISOString().split("T")[0];
    const isSelected = offset === 0;

    const dayName = d.toLocaleDateString("en-GB", { weekday: "short", month: "short", day: "numeric" });
    const dayOfWeek = d.getDay();
    let dayMultiplier = 1.0;
    if (dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0) {
      dayMultiplier = 1.07 + (Math.abs(offset) % 2 === 1 ? 0.04 : 0.01);
    } else if (dayOfWeek === 2 || dayOfWeek === 3) {
      dayMultiplier = 0.96;
    } else {
      dayMultiplier = 1.01;
    }
    // Only the searched date has a live fare; other dates are never estimated.
    const dayPrice = isSelected && Number.isFinite(basePrice) && basePrice > 0 ? basePrice : null;

    html += `
      <div class="ota-date-card ${isSelected ? 'active' : ''}" onclick="selectStripDate('${dateStr}')">
        <div class="ota-date-day">${dayName}</div>
        <div class="ota-date-price">${dayPrice ? '₹' + dayPrice.toLocaleString('en-IN') : 'Check fares'}</div>
        ${isSelected ? '<div class="ota-date-badge">● Selected Date</div>' : '<div class="ota-date-badge" style="background:#F1F5F9; color:#64748B;">Available</div>'}
      </div>
    `;
  }
  strip.innerHTML = html;
}

function selectStripDate(dateStr) {
  const depInput = document.getElementById("ota-departure-date");
  if (depInput) depInput.value = dateStr;
  FlyvisOtaState.route.departureDate = dateStr;
  executeOtaFlightSearch();
}

/**
 * Filter Engine & UI Rendering
 */
function applyFilters() {
  const flights = FlyvisOtaState.rawFlights || [];
  
  const stopNonstop = document.getElementById("flt-stop-nonstop")?.checked ?? true;
  const stop1stop = document.getElementById("flt-stop-1stop")?.checked ?? true;
  const stop2plus = document.getElementById("flt-stop-2plus")?.checked ?? true;
  const timeWindow = FlyvisOtaState.filters.timeWindow;
  const selAirlines = FlyvisOtaState.filters.selectedAirlines;
  const maxPrice = FlyvisOtaState.filters.maxPrice;

  const filtered = flights.filter(f => {
    // Stops filter
    const stopsStr = (f.stops || "nonstop").toLowerCase();
    const isNonstop = stopsStr.includes("nonstop") || stopsStr.includes("direct") || stopsStr === "0";
    const is1stop = stopsStr.includes("1 stop") || stopsStr === "1";
    const is2plus = stopsStr.includes("2 stop") || stopsStr.includes("3 stop") || (!isNonstop && !is1stop);

    if (isNonstop && !stopNonstop) return false;
    if (is1stop && !stop1stop) return false;
    if (is2plus && !stop2plus) return false;

    // Price range slider filter
    if (typeof maxPrice === "number" && maxPrice !== Infinity && f.basePrice > maxPrice) {
      return false;
    }

    // Time window filter
    if (timeWindow !== "any") {
      const depHour = parseDepartureHour(f.departureTime);
      if (timeWindow === "morning" && (depHour < 6 || depHour >= 12)) return false;
      if (timeWindow === "afternoon" && (depHour < 12 || depHour >= 18)) return false;
      if (timeWindow === "evening" && (depHour < 18 && depHour >= 6)) return false;
    }

    // Airlines filter: check if airline is in active selected set
    if (selAirlines.length > 0 && !selAirlines.includes(f.name)) {
      return false;
    }

    return true;
  });

  FlyvisOtaState.filteredFlights = filtered;
  sortAndRenderFlights(FlyvisOtaState.sortBy);
}

function handlePriceRangeSlider(val) {
  const num = parseInt(val, 10);
  FlyvisOtaState.filters.maxPrice = num;
  const valEl = document.getElementById("filter-max-price-val");
  if (valEl) valEl.textContent = `₹${num.toLocaleString('en-IN')}`;
  applyFilters();
}

function parseDepartureHour(timeStr) {
  if (!timeStr) return 12;
  const m = timeStr.match(/(\d+):(\d+)\s*(AM|PM)?/i);
  if (!m) return 12;
  let hrs = parseInt(m[1], 10);
  const ampm = m[3] ? m[3].toUpperCase() : null;
  if (ampm === "PM" && hrs < 12) hrs += 12;
  if (ampm === "AM" && hrs === 12) hrs = 0;
  return hrs;
}

function parseDepartureTimeInMinutes(timeStr) {
  if (!timeStr) return 720;
  const m = timeStr.match(/(\d+):(\d+)\s*(AM|PM)?/i);
  if (!m) return 720;
  let hrs = parseInt(m[1], 10);
  const mins = parseInt(m[2], 10) || 0;
  const ampm = m[3] ? m[3].toUpperCase() : null;
  if (ampm === "PM" && hrs < 12) hrs += 12;
  if (ampm === "AM" && hrs === 12) hrs = 0;
  return hrs * 60 + mins;
}

function setTimeWindowFilter(windowId) {
  FlyvisOtaState.filters.timeWindow = windowId;
  document.querySelectorAll(".ota-time-pill").forEach(p => {
    p.classList.toggle("selected", p.dataset.time === windowId);
  });
  applyFilters();
}

function setBaggagePreference(tier) {
  FlyvisOtaState.filters.baggage = tier;
  applyFilters();
}

/**
 * Render Operating Airlines Filter Checkboxes
 */
function renderAirlinesFilter() {
  const container = document.getElementById("ota-airlines-filter-list");
  if (!container) return;

  const airlinesCount = {};
  const airlinesMinPrice = {};

  (FlyvisOtaState.rawFlights || []).forEach(f => {
    airlinesCount[f.name] = (airlinesCount[f.name] || 0) + 1;
    if (!airlinesMinPrice[f.name] || f.basePrice < airlinesMinPrice[f.name]) {
      airlinesMinPrice[f.name] = f.basePrice;
    }
  });

  const names = Object.keys(airlinesCount);
  if (names.length === 0) {
    container.innerHTML = `<span style="font-size:12px; color:#64748B;">All operating carriers</span>`;
    return;
  }

  // If selectedAirlines is empty or needs reset, default to ALL operating airlines checked
  if (!FlyvisOtaState.filters.selectedAirlines || FlyvisOtaState.filters.selectedAirlines.length === 0) {
    FlyvisOtaState.filters.selectedAirlines = [...names];
  }

  let html = `
    <div style="display:flex; justify-content:space-between; margin-bottom:8px; font-size:11px;">
      <span style="color:#2E7D7E; font-weight:700; cursor:pointer;" onclick="selectAllAirlines(true)">Select All</span>
      <span style="color:#64748B; font-weight:700; cursor:pointer;" onclick="selectAllAirlines(false)">Clear All</span>
    </div>
  `;

  html += names.map(name => {
    const isChecked = FlyvisOtaState.filters.selectedAirlines.includes(name);
    return `
      <label class="ota-checkbox-label">
        <span>
          <input type="checkbox" value="${name}" ${isChecked ? 'checked' : ''} onchange="toggleAirlineFilter('${name}', this.checked)">
          ${name} <span style="font-size:11px; color:#94A3B8;">(${airlinesCount[name]})</span>
        </span>
        <span class="ota-filter-fare">₹${airlinesMinPrice[name].toLocaleString('en-IN')}</span>
      </label>
    `;
  }).join("");

  container.innerHTML = html;
}

function toggleAirlineFilter(name, isChecked) {
  const arr = FlyvisOtaState.filters.selectedAirlines;
  if (isChecked) {
    if (!arr.includes(name)) arr.push(name);
  } else {
    const idx = arr.indexOf(name);
    if (idx > -1) arr.splice(idx, 1);
  }
  applyFilters();
}

function selectAllAirlines(selectAll) {
  const allNames = Object.keys(
    (FlyvisOtaState.rawFlights || []).reduce((acc, f) => { acc[f.name] = true; return acc; }, {})
  );

  FlyvisOtaState.filters.selectedAirlines = selectAll ? [...allNames] : [];
  renderAirlinesFilter();
  applyFilters();
}

function updateFilterFares() {
  const flights = FlyvisOtaState.rawFlights || [];
  let minNonstop = Infinity, min1stop = Infinity, min2plus = Infinity;
  let minPrice = Infinity, maxPrice = -Infinity;

  flights.forEach(f => {
    if (f.basePrice < minPrice) minPrice = f.basePrice;
    if (f.basePrice > maxPrice) maxPrice = f.basePrice;

    const stopsStr = (f.stops || "").toLowerCase();
    if (stopsStr.includes("nonstop") || stopsStr.includes("direct") || stopsStr === "0") {
      if (f.basePrice < minNonstop) minNonstop = f.basePrice;
    } else if (stopsStr.includes("1 stop") || stopsStr === "1") {
      if (f.basePrice < min1stop) min1stop = f.basePrice;
    } else {
      if (f.basePrice < min2plus) min2plus = f.basePrice;
    }
  });

  if (minPrice === Infinity) minPrice = 3000;
  if (maxPrice === -Infinity) maxPrice = 120000;

  // Calibrate slider dynamically
  const sliderMin = Math.max(1000, Math.floor(minPrice * 0.9 / 500) * 500);
  const sliderMax = Math.ceil(maxPrice * 1.1 / 500) * 500;

  const slider = document.getElementById("filter-price-slider");
  const minLbl = document.getElementById("filter-min-price-lbl");
  const maxLbl = document.getElementById("filter-max-price-lbl");
  const valEl = document.getElementById("filter-max-price-val");

  if (slider) {
    slider.min = sliderMin;
    slider.max = sliderMax;
    slider.step = sliderMax > 50000 ? "1000" : "500";

    if (FlyvisOtaState.filters.maxPrice === Infinity || FlyvisOtaState.filters.maxPrice > sliderMax || FlyvisOtaState.filters.maxPrice < sliderMin) {
      FlyvisOtaState.filters.maxPrice = sliderMax;
      slider.value = sliderMax;
      if (valEl) valEl.textContent = `₹${sliderMax.toLocaleString('en-IN')}`;
    } else {
      slider.value = FlyvisOtaState.filters.maxPrice;
      if (valEl) valEl.textContent = `₹${FlyvisOtaState.filters.maxPrice.toLocaleString('en-IN')}`;
    }
  }

  if (minLbl) minLbl.textContent = `₹${sliderMin.toLocaleString('en-IN')}`;
  if (maxLbl) maxLbl.textContent = `₹${sliderMax.toLocaleString('en-IN')}`;

  const elNonstop = document.getElementById("fare-label-nonstop");
  const el1stop = document.getElementById("fare-label-1stop");
  const el2plus = document.getElementById("fare-label-2plus");

  if (elNonstop) elNonstop.textContent = minNonstop !== Infinity ? `from ₹${minNonstop.toLocaleString('en-IN')}` : "None";
  if (el1stop) el1stop.textContent = min1stop !== Infinity ? `from ₹${min1stop.toLocaleString('en-IN')}` : "None";
  if (el2plus) el2plus.textContent = min2plus !== Infinity ? `from ₹${min2plus.toLocaleString('en-IN')}` : "None";
}

function resetAllFilters() {
  const elNonstop = document.getElementById("flt-stop-nonstop");
  const el1stop = document.getElementById("flt-stop-1stop");
  const el2plus = document.getElementById("flt-stop-2plus");
  if (elNonstop) elNonstop.checked = true;
  if (el1stop) el1stop.checked = true;
  if (el2plus) el2plus.checked = true;
  FlyvisOtaState.filters.timeWindow = "any";
  setTimeWindowFilter("any");
  FlyvisOtaState.filters.maxPrice = Infinity;
  updateFilterFares();
  selectAllAirlines(true);
}

/**
 * Fare shown and charged. Flyvo has no card or bank offers, so there is never a discount (cards removed 7 Nov 2026).
 * The shape is kept because the review, payment and booking code read these fields.
 */
function computeFlightFintechPrice(baseFare) {
  const fare = Math.max(0, Number(baseFare) || 0);
  return { grossPrice: fare, cardDiscount: 0, bestCardName: null, netPrice: fare };
}

/*
 * Smart Booking fee (Zaid, 24-25 Nov 2026). GST included, separate from the fare, never part of a saving.
 *   Domestic:      ₹299 for up to 2 travellers + ₹149 for each extra traveller. Savings share 100%.
 *   International: ₹899 for up to 2 travellers + ₹399 for each extra traveller. Savings share 80%.
 * Only Smart Bookings pay it (domestic 14+ days out, international 21+ days, a route we can watch).
 * Book now bookings pay no fee. The savings share is given as Flyvo Credits by the server (functions/wallet.js).
 */
const FLYVO_SMART_BOOKING_FEE = Object.freeze({
  domestic: Object.freeze({ base: 299, extra: 149, sharePercent: 100 }),
  international: Object.freeze({ base: 899, extra: 399, sharePercent: 80 })
});
function flyvoSmartBookingFee(eligibility, travellers) {
  const n = Math.max(1, Math.floor(Number(travellers) || 1));
  const kind = eligibility && eligibility.isDomestic ? 'domestic' : 'international';
  const t = FLYVO_SMART_BOOKING_FEE[kind];
  if (!eligibility || !eligibility.isEligible) return { applies: false, amount: 0, kind, travellers: n, sharePercent: t.sharePercent };
  const extraTravellers = Math.max(0, n - 2);
  return { applies: true, amount: t.base + extraTravellers * t.extra, base: t.base, extra: t.extra, extraTravellers, kind, travellers: n, sharePercent: t.sharePercent };
}
const flyvoRound2 = v => Math.round(Number(v) * 100) / 100;
/* Who is travelling right now: the traveller cards once they exist (each card knows if it is an adult, a child or an
   infant), else the party picker. Search, fare check and totals all ask here, so they always agree. */
window.FlyvisPax = {
  current() {
    const cards = (typeof FlyvisOtaState !== "undefined" && FlyvisOtaState.modalTravelers) || [];
    if (cards.length) {
      const n = { adults: 0, children: 0, infants: 0 };
      cards.forEach(c => { n[c.ptype === "CHILD" ? "children" : c.ptype === "INFANT" ? "infants" : "adults"] += 1; });
      return n;
    }
    const P = (typeof FlyvisCustomUIState !== "undefined" && FlyvisCustomUIState.passengers) || {};
    return { adults: Math.max(1, P.adults | 0), children: P.children | 0, infants: P.infants | 0 };
  }
};
/* The one place the checkout total is worked out: the payment summary and the saved booking both use it.
   Fare per traveller x travellers + extras + Smart Booking fee. Flyvo Credits can't be spent yet (that will be
   done on the server), so nothing is taken off here. */
function flyvoCheckoutTotals() {
  const st = FlyvisOtaState || {};
  const flight = st.selectedFlightForBooking;
  if (!flight) return null;
  const unit = Number(computeFlightFintechPrice(Number(flight.adjustedPrice ?? flight.basePrice)).grossPrice);
  if (!Number.isFinite(unit) || unit <= 0) return null;
  const travellers = Math.max(1, Math.min(30, Number((st.modalTravelers && st.modalTravelers.length) || (st.route && st.route.travelers)) || 1));
  // Each passenger type has its own fare (TripJack prices them separately). If a child's or infant's fare wasn't sent,
  // the adult fare stands in (children almost always pay the adult fare); infants are never added after the search.
  const pax = window.FlyvisPax.current();
  const sel = flight.selectedFare || {};
  const grossOf = base => { const g = Number(computeFlightFintechPrice(Number(base)).grossPrice); return Number.isFinite(g) && g > 0 ? g : unit; };
  const unitChild = Number(sel.priceChild) > 0 ? grossOf(sel.priceChild) : unit;
  const unitInfant = Number(sel.priceInfant) > 0 ? grossOf(sel.priceInfant) : unit;
  const fareTotal = flyvoRound2(unit * pax.adults + unitChild * pax.children + unitInfant * pax.infants);
  const ancTotal = flyvoRound2((st.selectedAncillaries || []).reduce((sum, a) => sum + (Number(a.price) || 0), 0));
  const eligibility = evaluatePriceLockEligibility(st.route, st.rawFlights);
  const fee = flyvoSmartBookingFee(eligibility, travellers);
  return { unit, unitChild, unitInfant, pax, travellers, fareTotal, ancTotal, fee, eligibility, total: flyvoRound2(fareTotal + ancTotal + fee.amount) };
}
window.flyvoSmartBookingFee = flyvoSmartBookingFee;
window.flyvoCheckoutTotals = flyvoCheckoutTotals;

/**
 * Realistic Commercial Aircraft Fleet Mapping
 */
function getAircraftModelForAirline(airlineName, orig, dest) {
  const isLongHaul = !(["DEL","BOM","BLR","HYD","MAA","CCU","COK","AMD","GOI","PNQ","VGA"].includes(orig) && 
                       ["DEL","BOM","BLR","HYD","MAA","CCU","COK","AMD","GOI","PNQ","VGA"].includes(dest));
  
  const name = (airlineName || "").toLowerCase();

  if (name.includes("emirates")) {
    return (orig === "NRT" || dest === "NRT" || orig === "LHR" || dest === "LHR") 
      ? "Airbus A380-800 Superjumbo" 
      : "Boeing 777-300ER Widebody";
  }
  if (name.includes("qatar")) {
    return isLongHaul ? "Airbus A350-1000 / Boeing 787-9 Dreamliner" : "Boeing 777-300ER";
  }
  if (name.includes("srilankan")) {
    return "Airbus A330-300 Widebody";
  }
  if (name.includes("singapore")) {
    return "Airbus A350-900 / Boeing 787-10 Dreamliner";
  }
  if (name.includes("air india express") || name.includes("akasa")) {
    return "Boeing 737 MAX 8";
  }
  if (name.includes("air india")) {
    return isLongHaul ? "Airbus A350-900 / Boeing 787-8 Dreamliner" : "Airbus A320neo";
  }
  if (name.includes("indigo")) {
    return (orig === "IST" || dest === "IST") ? "Boeing 777-300ER (Widebody Lease)" : "Airbus A321neo / A320neo";
  }
  if (name.includes("spicejet") || name.includes("flydubai")) {
    return "Boeing 737 MAX 8 / Boeing 737-800";
  }
  if (name.includes("thai") || name.includes("cathay")) {
    return "Airbus A350-900 / Boeing 777-300ER";
  }
  if (name.includes("turkish")) {
    return "Boeing 787-9 Dreamliner / Airbus A350-900";
  }
  if (name.includes("lufthansa")) {
    return "Airbus A350-900 / Boeing 747-8 Intercontinental";
  }
  if (name.includes("british airways") || name.includes("virgin")) {
    return "Boeing 787-9 Dreamliner / Airbus A350-1000";
  }
  if (name.includes("egyptair")) {
    return "Boeing 787-9 Dreamliner";
  }
  if (name.includes("etihad")) {
    return "Boeing 787-10 Dreamliner / Airbus A350-1000";
  }
  if (name.includes("asiana") || name.includes("jal") || name.includes("ana")) {
    return "Airbus A350-900 / Boeing 777-300ER";
  }

  return isLongHaul ? "Boeing 787-9 Dreamliner Widebody" : "Airbus A320neo";
}

/**
 * Sort and Render Flight Results Matrix Stream
 */
function sortAndRenderFlights(sortBy) {
  FlyvisOtaState.sortBy = sortBy || "cheapest";
  const listContainer = document.getElementById("ota-flight-results-list");
  const counterEl = document.getElementById("ota-results-counter");
  if (!listContainer) return;

  const flights = [...FlyvisOtaState.filteredFlights];

  if (sortBy === "cheapest") {
    flights.sort((a, b) => a.basePrice - b.basePrice);
  } else if (sortBy === "fastest") {
    flights.sort((a, b) => parseDurationToMinutes(a.duration) - parseDurationToMinutes(b.duration));
  } else if (sortBy === "earliest") {
    flights.sort((a, b) => parseDepartureTimeInMinutes(a.departureTime) - parseDepartureTimeInMinutes(b.departureTime));
  }

  // Synchronize state so modal selection indexes match 1-to-1 with rendered cards
  FlyvisOtaState.filteredFlights = flights;

  if (counterEl) {
    counterEl.textContent = `Showing ${flights.length} flights for ${FlyvisOtaState.route.origCode} → ${FlyvisOtaState.route.destCode}`;
  }

  if (flights.length === 0) {
    listContainer.innerHTML = `
      <div style="background:#FFFFFF; border:1.5px dashed var(--fv-border); border-radius:12px; padding:40px; text-align:center;">
        <div style="font-size:18px; font-weight:800; color:var(--fv-navy); margin-bottom:6px;">No flights match your filters</div>
        <p style="font-size:13px; color:var(--fv-muted); margin-bottom:16px;">Try expanding your departure window or stops filter.</p>
        <button type="button" onclick="resetAllFilters()" style="padding:8px 18px; background:var(--fv-primary); color:#fff; border:none; border-radius:6px; font-weight:700; cursor:pointer;">Reset Filters</button>
      </div>
    `;
    return;
  }

  const eligibility = evaluatePriceLockEligibility(FlyvisOtaState.route, flights);

  listContainer.innerHTML = flights.map((flight, idx) => {
    const fin = computeFlightFintechPrice(flight.basePrice);
    const airlineMeta = AIRLINE_INFO[flight.name] || { code: flight.name.substring(0,2).toUpperCase(), color: "#2E7D7E", textColor: "#fff" };
    const flightNum = flight.flightNum || `${airlineMeta.code} ${1000 + idx * 15}`;
    const stopsClass = (flight.stops || "").toLowerCase().includes("nonstop") ? "nonstop" : "";
    const aircraftModel = getAircraftModelForAirline(flight.name, FlyvisOtaState.route.origCode, FlyvisOtaState.route.destCode);
    const bp = getAirlineBaggagePolicy(flight.name);  // ATPCO baggage policy

    // Split departure and arrival times
    const times = (flight.departureTime || "08:00 AM – 11:30 AM").split("–").map(s => s.trim());
    const depTime = times[0] || "08:00 AM";
    const arrTime = times[1] || "11:30 AM";
    const midnightInfo = getMidnightDepartureInfo(depTime, FlyvisOtaState.route && FlyvisOtaState.route.departureDate);
    const connSafety = evaluateConnectionSafety(flight, FlyvisOtaState.route?.origCode, FlyvisOtaState.route?.destCode);
    const isRiskyTransfer = connSafety && connSafety.transferType === 'RISKY_SELF_TRANSFER';
    const isSafeTransfer = connSafety && connSafety.transferType === 'SAFE_SELF_TRANSFER';

    // Badge indicating fare protection status based on Look-to-Book & advance purchase rules
    let protectionBadge = '';
    if (eligibility.isEligible) {
      protectionBadge = `
        <div style="display:inline-flex; align-items:center; gap:4px; font-size:10px; font-weight:800; color:#0F766E; background:#F0FDFA; border:1px solid #99F6E4; padding:2px 7px; border-radius:5px; margin-bottom:4px;">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          <span>Price Lock Protected</span>
        </div>
      `;
    } else if (eligibility.status === 'SURGE_WINDOW') {
      protectionBadge = `
        <div style="display:inline-flex; align-items:center; gap:4px; font-size:10px; font-weight:800; color:#92400E; background:#FFFBEB; border:1px solid #ffe38f; padding:2px 7px; border-radius:5px; margin-bottom:4px;">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>Surge Window (Instant Only)</span>
        </div>
      `;
    } else if (eligibility.status === 'MONOPOLY_ROUTE') {
      protectionBadge = `
        <div style="display:inline-flex; align-items:center; gap:4px; font-size:10px; font-weight:800; color:#334155; background:#F1F5F9; border:1px solid #CBD5E1; padding:2px 7px; border-radius:5px; margin-bottom:4px;">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          <span>Fixed Tariff Route</span>
        </div>
      `;
    }

    return `
      <article class="ota-flight-card" style="border: 1px solid #E2E8F0; border-radius: 14px; background: #FFFFFF; box-shadow: 0 1px 3px rgba(0,0,0,0.04); margin-bottom: 12px; overflow: hidden; transition: all 0.2s ease;">
        
        <div class="ota-card-main-row" style="padding: 16px 22px; display: grid; grid-template-columns: 210px 1fr 170px; align-items: center; gap: 20px;">
          
          <!-- 1. Airline Column -->
          <div class="ota-airline-col" style="display: flex; align-items: center; gap: 12px;">
            <div class="ota-airline-logo-badge" style="background:${airlineMeta.color}; color:${airlineMeta.textColor}; width: 38px; height: 38px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px; flex-shrink: 0; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
              ${airlineMeta.code}
            </div>
            <div style="min-width: 0;">
              <div class="ota-airline-name" style="font-size: 14px; font-weight: 800; color: #0D1B2A; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${flight.name}</div>
              <div style="font-size: 11.5px; color: #64748B; margin-top: 2px;">
                <span>${flightNum}</span>
                <span> · </span>
                <span>${bp.includedKg > 0 ? bp.includedKg + 'kg Bag' : 'Cabin Only'}</span>
              </div>
            </div>
          </div>

          <!-- 2. Flight Path & Times Column -->
          <div class="ota-path-col" style="display: flex; align-items: center; justify-content: center; gap: 24px;">
            <div class="ota-time-box" style="text-align: right; min-width: 65px;">
              <div class="ota-time-val" style="font-size: 18px; font-weight: 900; color: #0D1B2A; letter-spacing: -0.5px;">${depTime}</div>
              <div class="ota-airport-code" style="font-size: 12px; font-weight: 700; color: #64748B;">${FlyvisOtaState.route.origCode}</div>
            </div>

            <div class="ota-duration-track" style="flex: 1; max-width: 140px; text-align: center;">
              <div class="ota-duration-txt" style="font-size: 11px; font-weight: 600; color: #64748B; margin-bottom: 4px;">${flight.duration || '3 hr 30 min'}</div>
              <div class="ota-track-line-visual" style="height: 2px; background: #E2E8F0; position: relative; margin: 0 4px;">
                ${!stopsClass ? '<div class="ota-track-stop-dot" style="position: absolute; top: -3px; left: 50%; transform: translateX(-50%); width: 7px; height: 7px; border-radius: 50%; background: #2E7D7E; border: 1.5px solid #fff;"></div>' : ''}
              </div>
              <div class="ota-stops-label ${stopsClass}" style="font-size: 11px; font-weight: 700; margin-top: 4px; color: ${stopsClass ? '#059669' : '#64748B'};">
                ${flight.stops || 'Nonstop'}
                ${connSafety && connSafety.isSelfTransfer ? '<span style="color:#D97706; font-size:10px; margin-left:4px; font-weight:700;">· Self-transfer</span>' : ''}
              </div>
            </div>

            <div class="ota-time-box" style="text-align: left; min-width: 65px;">
              <div class="ota-time-val" style="font-size: 18px; font-weight: 900; color: #0D1B2A; letter-spacing: -0.5px;">${arrTime}</div>
              <div class="ota-airport-code" style="font-size: 12px; font-weight: 700; color: #64748B;">${FlyvisOtaState.route.destCode}</div>
            </div>
          </div>

          <!-- 3. Price & Booking CTA Column -->
          <div class="ota-price-col" style="text-align: right; border-left: 1px solid #F1F5F9; padding-left: 20px;">
            ${protectionBadge}
            <div class="ota-net-price" style="font-size: 20px; font-weight: 900; color: #0D1B2A; letter-spacing: -0.5px;">₹${fin.netPrice.toLocaleString('en-IN')}</div>
            <div style="font-size: 10.5px; color: #94A3B8; margin: 2px 0 2px;">Taxes included</div>
            <div style="font-size: 10px; font-weight: 600; color: #64748B; margin-bottom: 6px;">Verified Retail Benchmark</div>
            
            <button type="button" class="btn-ota-select" onclick="openFlightBookingModal(${idx})" style="padding: 8px 16px; background: #2E7D7E; color: #FFFFFF; border: none; border-radius: 10px; font-size: 13px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; transition: all 0.15s ease;">
              <span>Select Flight</span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
            </button>
          </div>

        </div>

        <!-- Clean Subtle Expandable Drawer Toggle -->
        <div class="ota-drawer-toggle" onclick="toggleFlightDrawer(${idx})" style="padding: 6px 20px; background: #F8FAFC; border-top: 1px solid #F1F5F9; font-size: 11px; font-weight: 600; color: #64748B; cursor: pointer; display: flex; justify-content: space-between; align-items: center;">
          <span>Flight details &amp; baggage policy</span>
          <span id="drawer-arrow-${idx}" style="font-size: 9px; transition: transform 0.2s;">▼</span>
        </div>

        <div class="ota-card-drawer" id="flight-drawer-${idx}">
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:14px; font-size:12px;">
            <div>
              <strong>Itinerary:</strong> ${FlyvisOtaState.route.origName} (${FlyvisOtaState.route.origCode}) → ${FlyvisOtaState.route.destName} (${FlyvisOtaState.route.destCode})<br>
              <strong>Date:</strong> ${formatDisplayDate(FlyvisOtaState.route.departureDate)}<br>
              <strong>Flight:</strong> ${flight.name} (${flightNum})<br>
              <strong>Connection Safety:</strong> <span style="font-weight:700; color:${isRiskyTransfer ? '#DC2626' : (isSafeTransfer ? '#D97706' : '#166534')};">${connSafety ? connSafety.badgeText : 'Protected Direct'}</span>
            </div>
            <div>
              ${(() => {
                const bp = getAirlineBaggagePolicy(flight.name);
                const checkedLabel = bp.includedKg === 0
                  ? `<span style="color:#D97706; font-weight:700;">0kg Checked (Lite Fare)</span>`
                  : `<span style="color:#059669; font-weight:700;">${bp.includedKg}kg Check-in Included</span>`;
                const tierBadges = bp.tiers.map(t =>
                  `<span style="display:inline-block; margin:1px 2px 0 0; padding:1px 6px; border-radius:10px; font-size:10px; font-weight:700; background:${t.priceDelta===0?'#F0FDF4':'#EFF6FF'}; color:${t.priceDelta===0?'#059669':'#2563EB'}; border:1px solid ${t.priceDelta===0?'#BBF7D0':'#BFDBFE'};">${t.label}${t.priceDelta>0?' +₹'+t.priceDelta.toLocaleString('en-IN'):''}</span>`
                ).join('');
                return `<strong>Baggage:</strong> ${bp.cabinKg}kg Cabin • ${checkedLabel}<br><span style="margin-top:3px; display:block; font-size:10px; color:#64748B;">Fare Families: ${tierBadges}</span>`;
              })()}
              <strong>Cabin:</strong> ${FlyvisOtaState.route.cabinClass.replace('_', ' ').toUpperCase()}<br>
              <strong>Operating Aircraft:</strong> <span style="color:#2E7D7E; font-weight:700;">${aircraftModel}</span>
            </div>
            <div>
              <strong>Fare:</strong> <span style="color:#0F766E; font-weight:700;">Live airline fare</span><br>
              <button type="button" onclick="openFlightSpecificAlertModal(${idx})" style="margin-top:6px; background:#EAF6F6; color:#2E7D7E; border:1px solid #2E7D7E; border-radius:6px; padding:5px 10px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>
                <span>${eligibility.isEligible ? `Set Preferences & Lock Fare (${flight.name})` : `Flight Preferences & Tariffs (${flight.name})`}</span>
              </button>
            </div>
          </div>
        </div>

      </article>
    `;
  }).join("");
}

function parseDurationToMinutes(durStr) {
  if (!durStr) return 180;
  let mins = 0;
  const hMatch = durStr.match(/(\d+)\s*hr/i);
  const mMatch = durStr.match(/(\d+)\s*min/i);
  if (hMatch) mins += parseInt(hMatch[1]) * 60;
  if (mMatch) mins += parseInt(mMatch[1]);
  return mins > 0 ? mins : 180;
}

function toggleFlightDrawer(idx) {
  const drawer = document.getElementById(`flight-drawer-${idx}`);
  const arrow = document.getElementById(`drawer-arrow-${idx}`);
  if (drawer) {
    const isOpen = drawer.classList.toggle("open");
    if (arrow) arrow.textContent = isOpen ? "▲" : "▼";
  }
}

/**
 * Slide-Over Boarding Pass Booking Modal Logic
 */
function openFlightBookingModal(flightIdx) {
  // 1. Safely resolve target flight with fallbacks
  const idx = (typeof flightIdx === "number") ? flightIdx : parseInt(flightIdx, 10);
  const flight = (FlyvisOtaState.filteredFlights && FlyvisOtaState.filteredFlights[idx]) ||
                 (FlyvisOtaState.rawFlights && FlyvisOtaState.rawFlights[idx]) ||
                 (FlyvisOtaState.filteredFlights && FlyvisOtaState.filteredFlights[0]) ||
                 (FlyvisOtaState.rawFlights && FlyvisOtaState.rawFlights[0]) ||
                 null;

  if (!flight) {
    console.warn("No flight found for index:", flightIdx);
    return;
  }

  FlyvisOtaState.selectedFlightForBooking = flight;
  FlyvisOtaState.pointsBurn = { points: 0, rate: 1.0, cashValue: 0 };
  FlyvisOtaState.selectedAncillaries = [];
  FlyvisOtaState.selectedPaymentMethod = 'upi';
  FlyvisOtaState.uploadedPassportFile = null;

  const modal = document.getElementById("ota-booking-modal");
  if (!modal) {
    console.error("Booking modal #ota-booking-modal not found in DOM");
    return;
  }

  // Ensure modal is immediately displayed
  modal.style.display = "flex";

  FlyvisOtaState.route = FlyvisOtaState.route || {};
  const origCode = FlyvisOtaState.route.origCode || "DEL";
  const destCode = FlyvisOtaState.route.destCode || "DXB";
  const origName = FlyvisOtaState.route.origName || "New Delhi";
  const destName = FlyvisOtaState.route.destName || "Dubai";
  const dateFormatted = formatDisplayDate(FlyvisOtaState.route.departureDate || "2026-09-17");

  const subTitle = document.getElementById("modal-route-subtitle");
  const routePill = document.getElementById("modal-route-pill");

  if (subTitle) {
    subTitle.textContent = `${origName} (${origCode}) → ${destName} (${destCode}) • ${dateFormatted}`;
  }
  if (routePill) {
    routePill.textContent = `${origCode} → ${destCode}`;
  }

  try {
    // 1. Reset direct passport upload UI
    const uploadedBadge = document.getElementById("direct-passport-uploaded-badge");
    if (uploadedBadge) uploadedBadge.style.display = "none";
    const fileInput = document.getElementById("direct-passport-file-input");
    if (fileInput) fileInput.value = "";

    // 2. Render Step 1 Flight Summary & Baggage
    renderStep1FlightSummary(flight);
    renderStep1Baggage(flight);

    // 3. Reset Ancillary checkboxes
    ["chk-anc-meal", "chk-anc-wheelchair"].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.checked = false;
    });
    const ancBadge = document.getElementById("modal-anc-selected-badge");
    if (ancBadge) ancBadge.textContent = "0 Added";
    const ancRow = document.getElementById("modal-anc-row");
    if (ancRow) ancRow.style.display = "none";

    // 4. Reset points slider
    const slider = document.getElementById("modal-points-slider");
    if (slider) slider.value = 0;
    if (typeof handlePointsSliderChange === "function") {
      handlePointsSliderChange(0);
    }

    // 5. Initialize Traveler Data from Travel Vault
    initModalTravelerSection();

    // 6. Navigate to Step 1
    goToBookingStep(1);

    // 7. Calculate and display live totals
    recalculateModalTotals();
  } catch (err) {
    console.error("Error initializing flight booking modal:", err);
  }
}

function renderStep1FlightSummary(flight) {
  const card = document.getElementById("step1-flight-summary-card");
  if (!card) return;

  const times = (flight.departureTime || "").split("–").map(s => s.trim());
  const depTime = times[0] || flight.departureTime || "08:00 AM";
  const arrTime = times[1] || "11:30 AM";
  const duration = flight.duration || "3h 30m";
  const stops = flight.stops || "Non-stop";
  const flightNum = flight.flightNum || `FL ${Math.floor(1000 + Math.random() * 8999)}`;
  const cabin = (FlyvisOtaState.route?.cabinClass || "Economy").toUpperCase();
  const depDateFormatted = formatDisplayDate(FlyvisOtaState.route?.departureDate);

  const mi = getMidnightDepartureInfo(depTime, FlyvisOtaState.route?.departureDate);
  const cs = evaluateConnectionSafety(flight, FlyvisOtaState.route?.origCode, FlyvisOtaState.route?.destCode);

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; border-bottom:1px solid #F1F5F9; padding-bottom:12px;">
      <div style="display:flex; align-items:center; gap:10px;">
        <div style="width:36px; height:36px; border-radius:8px; background:#F1F5F9; display:flex; align-items:center; justify-content:center; color:#2E7D7E;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>
        </div>
        <div>
          <div style="font-size:15px; font-weight:800; color:#0D1B2A;">${flight.name}</div>
          <div style="font-size:11.5px; color:#64748B;">Flight ${flightNum} &bull; ${cabin}</div>
        </div>
      </div>
      <span style="font-size:11px; font-weight:700; color:#059669; background:#DCFCE7; border:1px solid #BBF7D0; padding:3px 10px; border-radius:12px;">
        Guaranteed Locked Fare
      </span>
    </div>

    <!-- Route Corridor -->
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px; padding:6px 0;">
      <div style="flex:1;">
        <div style="font-size:22px; font-weight:900; color:#0D1B2A; line-height:1.1;">${depTime}</div>
        <div style="font-size:13px; font-weight:700; color:#1E293B; margin-top:2px;">${FlyvisOtaState.route?.origCode}</div>
        <div style="font-size:11px; color:#64748B;">${FlyvisOtaState.route?.origName}</div>
      </div>

      <div style="flex:1.4; text-align:center; padding:0 10px;">
        <div style="font-size:11px; font-weight:700; color:#64748B; margin-bottom:4px;">${duration}</div>
        <div style="display:flex; align-items:center; justify-content:center; gap:6px;">
          <div style="height:1px; background:#CBD5E1; flex:1;"></div>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="#2E7D7E"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/></svg>
          <div style="height:1px; background:#CBD5E1; flex:1;"></div>
        </div>
        <div style="font-size:10.5px; font-weight:700; color:#059669; margin-top:4px;">${stops}</div>
      </div>

      <div style="flex:1; text-align:right;">
        <div style="font-size:22px; font-weight:900; color:#0D1B2A; line-height:1.1;">${arrTime}</div>
        <div style="font-size:13px; font-weight:700; color:#1E293B; margin-top:2px;">${FlyvisOtaState.route?.destCode}</div>
        <div style="font-size:11px; color:#64748B;">${FlyvisOtaState.route?.destName}</div>
      </div>
    </div>

    <!-- Date Pill -->
    <div style="padding:8px 12px; background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; font-size:11.5px; color:#334155; display:flex; align-items:center; justify-content:space-between;">
      <div style="display:flex; align-items:center; gap:6px;">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        <span>Departure Date: <strong>${depDateFormatted}</strong></span>
      </div>
      <span style="font-size:11px; color:#64748B;">Auto Web Check-in Included</span>
    </div>

    ${mi ? `
      <div style="margin-top:10px; padding:10px 14px; background:#FFFBEB; border:1px solid #ffe38f; border-radius:10px; font-size:11.5px; color:#92400E; line-height:1.45;">
        <div style="font-weight:800; display:flex; align-items:center; gap:6px; margin-bottom:2px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>Airport Arrival Notice</span>
        </div>
        <div>Departs at <strong>${mi.departureTime}</strong> on <strong>${mi.departureDateFormatted}</strong> (early morning). Reach airport on <strong>${mi.previousDateFormatted}</strong> by <strong>${mi.suggestedArrivalTime}</strong>.</div>
      </div>
    ` : ''}

    ${cs && !cs.isNonstop && cs.transferType !== 'PROTECTED_INTERLINE' ? `
      <div style="margin-top:10px; padding:10px 14px; background:#FFF1F2; border:1px solid #FECDD3; border-radius:10px; font-size:11.5px; color:#9F1239; line-height:1.45;">
        <div style="font-weight:800; display:flex; align-items:center; gap:6px; margin-bottom:2px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#E11D48" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          <span>Connection Notice</span>
        </div>
        <div>${cs.warning}</div>
      </div>
    ` : ''}
  `;
}

function renderStep1Baggage(flight) {
  const wrap = document.getElementById("step1-baggage-options-wrap");
  const badge = document.getElementById("modal-baggage-status-badge");
  if (!wrap) return;

  const bp = getAirlineBaggagePolicy(flight.name);
  const isLite = bp.includedKg === 0;

  if (badge) {
    badge.textContent = isLite ? "0kg Checked" : `${bp.includedKg}kg Included`;
    badge.style.background = isLite ? "#FEF3C7" : "#DCFCE7";
    badge.style.borderColor = isLite ? "#ffe38f" : "#BBF7D0";
    badge.style.color = isLite ? "#92400E" : "#166534";
  }

  if (isLite) {
    wrap.innerHTML = `
      <div style="font-size:11.5px; color:#64748B; margin-bottom:8px;">
        Cabin bag: <strong>${bp.cabinKg}kg</strong> included. Checked luggage is not included on this Lite fare.
      </div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        <label style="display:flex; align-items:center; gap:8px; padding:7px 10px; border:1px solid #E2E8F0; border-radius:8px; cursor:pointer; background:#FAFAFA;">
          <input type="radio" name="modal-baggage-slab" value="bag_none" data-name="" data-price="0" onchange="handleBaggageSlabChange(this)" style="accent-color:#2E7D7E;">
          <div style="font-size:11.5px; line-height:1.3;">
            <div style="font-weight:700; color:#475569;">Cabin bag only (0kg checked luggage)</div>
            <div style="color:#94A3B8; font-size:10px;">Airport check-in counter fee: ₹3,500+</div>
          </div>
        </label>
        ${bp.paidSlabs.map((slab, si) => `
          <label style="display:flex; align-items:center; gap:8px; padding:7px 10px; border:1px solid #E2E8F0; border-radius:8px; cursor:pointer; background:#FAFAFA;">
            <input type="radio" name="modal-baggage-slab" value="bag_${slab.weight}kg" data-name="${slab.label}" data-price="${slab.price}" onchange="handleBaggageSlabChange(this)" style="accent-color:#2E7D7E;" ${si===0?'checked':''}>
            <div style="font-size:11.5px; line-height:1.3;">
              <div style="font-weight:700; color:#0D1B2A;">${slab.label}</div>
              <div style="color:#059669; font-weight:700; font-size:10.5px;">+₹${slab.price.toLocaleString('en-IN')} prepaid discount rate</div>
            </div>
          </label>
        `).join('')}
      </div>
    `;
    const firstSlab = bp.paidSlabs[0];
    if (firstSlab) {
      FlyvisOtaState.selectedAncillaries = (FlyvisOtaState.selectedAncillaries || []).filter(a => !a.id.startsWith('bag_'));
      FlyvisOtaState.selectedAncillaries.push({ id: `bag_${firstSlab.weight}kg`, name: firstSlab.label, price: firstSlab.price });
    }
  } else {
    wrap.innerHTML = `
      <div style="font-size:11.5px; color:#334155; margin-bottom:8px;">
        Cabin: <strong>${bp.cabinKg}kg</strong> &bull; Checked Bag: <strong>${bp.includedKg}kg</strong> per passenger included free.
      </div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        <label style="display:flex; align-items:center; gap:8px; padding:7px 10px; border:1px solid #BBF7D0; border-radius:8px; cursor:pointer; background:#F0FDF4;">
          <input type="radio" name="modal-baggage-slab" value="bag_included" data-name="" data-price="0" onchange="handleBaggageSlabChange(this)" style="accent-color:#059669;" checked>
          <div style="font-size:11.5px; line-height:1.3;">
            <div style="font-weight:700; color:#065F46;">Standard Allowance: ${bp.includedKg}kg Checked Luggage</div>
            <div style="color:#059669; font-size:10.5px; font-weight:700;">Included at no extra charge</div>
          </div>
        </label>
        ${bp.paidSlabs.map(slab => `
          <label style="display:flex; align-items:center; gap:8px; padding:7px 10px; border:1px solid #E2E8F0; border-radius:8px; cursor:pointer; background:#FAFAFA;">
            <input type="radio" name="modal-baggage-slab" value="bag_${slab.weight}kg_extra" data-name="${slab.label} (Extra)" data-price="${slab.price}" onchange="handleBaggageSlabChange(this)" style="accent-color:#2E7D7E;">
            <div style="font-size:11.5px; line-height:1.3;">
              <div style="font-weight:700; color:#0D1B2A;">Add ${slab.label}</div>
              <div style="color:#2563EB; font-weight:700; font-size:10.5px;">+₹${slab.price.toLocaleString('en-IN')} extra weight allowance</div>
            </div>
          </label>
        `).join('')}
      </div>
    `;
  }
}

function renderStep3ReviewSummary() {
  const card = document.getElementById("step3-review-card");
  if (!card) return;

  const flight = FlyvisOtaState.selectedFlightForBooking;
  if (!flight) return;

  const leadPax = (FlyvisOtaState.modalTravelers && FlyvisOtaState.modalTravelers[0]) || {};
  const leadName = `${leadPax.title || 'Mr'} ${leadPax.firstName || ''} ${leadPax.lastName || ''}`.trim() || "Lead Passenger";
  const paxCount = (FlyvisOtaState.modalTravelers && FlyvisOtaState.modalTravelers.length) || 1;
  const phone = (document.getElementById("modal-contact-phone")?.value || "").trim();
  const email = (document.getElementById("modal-contact-email")?.value || "").trim();

  const fin = computeFlightFintechPrice(flight.basePrice);
  const pointsDiscount = FlyvisOtaState.pointsBurn.cashValue || 0;
  const ancTotal = (FlyvisOtaState.selectedAncillaries || []).reduce((sum, a) => sum + (a.price || 0), 0);
  const finalTotal = Math.max(0, fin.grossPrice - pointsDiscount + ancTotal);

  card.innerHTML = `
    <div style="font-size:13.5px; font-weight:800; color:#0D1B2A; margin-bottom:12px; display:flex; align-items:center; gap:8px;">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#2E7D7E" stroke-width="2.2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
      <span>Reservation Summary</span>
    </div>

    <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; font-size:12px; background:#FAFAFA; border:1px solid #E2E8F0; border-radius:10px; padding:12px 14px; margin-bottom:12px;">
      <div>
        <div style="font-size:10px; font-weight:700; color:#64748B; text-transform:uppercase;">FLIGHT &amp; ROUTE</div>
        <div style="font-weight:800; color:#0D1B2A; font-size:13px; margin-top:2px;">${FlyvisOtaState.route?.origCode} &rarr; ${FlyvisOtaState.route?.destCode}</div>
        <div style="color:#64748B; font-size:11px;">${flight.name} &bull; ${formatDisplayDate(FlyvisOtaState.route?.departureDate)}</div>
      </div>
      <div>
        <div style="font-size:10px; font-weight:700; color:#64748B; text-transform:uppercase;">TRAVELERS &amp; CABIN</div>
        <div style="font-weight:800; color:#0D1B2A; font-size:13px; margin-top:2px;">${paxCount} Passenger${paxCount > 1 ? 's' : ''}</div>
        <div style="color:#64748B; font-size:11px;">Lead: ${leadName}</div>
      </div>
      <div style="grid-column:1 / -1; border-top:1px solid #E2E8F0; padding-top:8px;">
        <div style="font-size:10px; font-weight:700; color:#64748B; text-transform:uppercase;">E-TICKET DISPATCH</div>
        <div style="color:#0D1B2A; font-weight:600; font-size:11.5px; margin-top:2px;">
          ${phone} &bull; ${email}
        </div>
      </div>
    </div>

    <div style="display:flex; justify-content:space-between; align-items:center; padding:12px 14px; background:#F0FDFA; border:1px solid #99F6E4; border-radius:10px;">
      <div>
        <div style="font-size:11px; font-weight:700; color:#0F766E;">Total Amount to Pay</div>
        <div style="font-size:10px; color:#115E59;">Instant airline booking with price guarantee</div>
      </div>
      <div style="font-size:22px; font-weight:900; color:#0D9488;">
        ₹${finalTotal.toLocaleString('en-IN')}
      </div>
    </div>
  `;

  const payBtnText = document.getElementById("btn-pay-text");
  if (payBtnText) {
    payBtnText.textContent = `Pay ₹${finalTotal.toLocaleString('en-IN')} & Confirm Booking`;
  }
}

function goToBookingStep(stepNum) {
  const step1 = document.getElementById("booking-step-1");
  const step2 = document.getElementById("booking-step-2");
  const step3 = document.getElementById("booking-step-3");
  const stepConf = document.getElementById("booking-step-confirmed");
  const backBtn = document.getElementById("modal-step-back-btn");
  const wizardBar = document.getElementById("booking-wizard-steps-bar");

  if (stepNum === 2) {
    if (!FlyvisOtaState.selectedFlightForBooking) return;
  } else if (stepNum === 3) {
    syncDomToModalTravelers();
    if (window.FlyvisTraveler && !window.FlyvisTraveler.validate()) return;

    // STRICT VALIDATION FOR ALL TRAVELERS: NAMES, PASSPORT NUMBER, EXPIRY & BIO-PAGE SCAN ARE STRICTLY MANDATORY
    for (let i = 0; i < (FlyvisOtaState.modalTravelers || []).length; i++) {
      const pax = FlyvisOtaState.modalTravelers[i];
      const paxLabel = pax.isLead ? "Lead Passenger" : `Traveller ${i + 1}`;

      if (!pax.firstName || !pax.lastName) {
        alert(`Please enter the ${paxLabel} First and Last Name before continuing.`);
        const fnInput = document.getElementById(`pax-input-fname-${i}`);
        if (fnInput) fnInput.focus();
        return;
      }

      // Passport Number check (MANDATORY)
      const cleanPass = (pax.passportNumber || "").trim().toUpperCase();
      if (!cleanPass || cleanPass.length < 6 || /primary|front|page|copy|passport/i.test(cleanPass)) {
        alert(`Passport Number is mandatory for ${paxLabel}.\n\nPlease enter a valid passport number (e.g. A1234567).`);
        const pInput = document.getElementById(`pax-input-passport-${i}`);
        if (pInput) {
          pInput.focus();
          pInput.style.borderColor = '#DC2626';
          pInput.style.background = '#FEF2F2';
        }
        return;
      }

      // Passport Expiry Date check (MANDATORY)
      if (!pax.passportExpiry) {
        alert(`Passport Expiry Date is mandatory for ${paxLabel}.\n\nPlease select the passport expiry date.`);
        const expInput = document.getElementById(`pax-input-expiry-${i}`);
        if (expInput) {
          expInput.focus();
          expInput.style.borderColor = '#DC2626';
          expInput.style.background = '#FEF2F2';
        }
        return;
      }

      // 6-Month validity check against departure date
      const expDate = new Date(pax.passportExpiry);
      const depDate = new Date(FlyvisOtaState.route?.departureDate || new Date());
      const diffMonths = (expDate - depDate) / (1000 * 60 * 60 * 24 * 30.4);
      if (diffMonths < 6) {
        if (!confirm(`Warning: Passport for ${paxLabel} expires within 6 months of travel (${pax.passportExpiry}). Many airlines refuse boarding (INAD). Are you sure you wish to proceed?`)) {
          return;
        }
      }

      // Passport Bio-Page scan check (STRICTLY MANDATORY)
      if (!pax.docAttachment) {
        alert(`Passport Bio-Page Scan is MANDATORY for ${paxLabel}.\n\nAirline regulations require a verified bio-page scan before ticket issuance. Please click 'Upload Passport Scan' to attach a passport copy.`);
        const fileInput = document.getElementById(`pax-file-input-${i}`);
        if (fileInput) fileInput.click();
        return;
      }
    }

    const phone = (document.getElementById("modal-contact-phone")?.value || "").trim();
    const email = (document.getElementById("modal-contact-email")?.value || "").trim();
    if (!phone || !email) {
      alert("Please provide both Mobile/WhatsApp Number and Email Address for ticket delivery.");
      const phInput = document.getElementById("modal-contact-phone");
      if (phInput && !phone) phInput.focus();
      return;
    }

    renderStep3ReviewSummary();
  }

  FlyvisOtaState.currentBookingStep = stepNum;

  if (step1) step1.style.display = (stepNum === 1) ? "block" : "none";
  if (step2) step2.style.display = (stepNum === 2) ? "block" : "none";
  if (step3) step3.style.display = (stepNum === 3) ? "block" : "none";
  if (stepConf) stepConf.style.display = "none";
  if (wizardBar) wizardBar.style.display = "flex";

  if (backBtn) backBtn.style.display = (stepNum > 1) ? "inline-flex" : "none";

  for (let i = 1; i <= 3; i++) {
    const ind = document.getElementById(`step-indicator-${i}`);
    const badge = document.getElementById(`step-badge-${i}`);
    if (ind && badge) {
      ind.classList.remove("active", "completed");
      if (i === stepNum) {
        ind.classList.add("active");
        badge.style.background = "#2E7D7E";
        badge.style.color = "#FFFFFF";
        badge.style.borderColor = "#2E7D7E";
        badge.innerHTML = `${i}`;
      } else if (i < stepNum) {
        ind.classList.add("completed");
        badge.style.background = "#059669";
        badge.style.color = "#FFFFFF";
        badge.style.borderColor = "#059669";
        badge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;
      } else {
        badge.style.background = "#F1F5F9";
        badge.style.color = "#64748B";
        badge.style.borderColor = "#CBD5E1";
        badge.innerHTML = `${i}`;
      }
    }
  }

  const modalBody = document.querySelector("#ota-booking-modal .ota-modal-body");
  if (modalBody) modalBody.scrollTop = 0;
}

function goPreviousBookingStep() {
  const current = FlyvisOtaState.currentBookingStep || 1;
  if (current > 1) {
    goToBookingStep(current - 1);
  }
}

function selectPaymentMethod(method) {
  return window.FlyvisPayment?.select(method);
}

function handleDirectPassportUpload(input) { return window.FlyvisTraveler?.upload(input,0); }

function removeDirectPassportUpload() { return window.FlyvisTraveler?.removeFile(0); }

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return "0 Bytes";
  const k = 1024;
  const sizes = ["Bytes", "KB", "MB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function syncDomToModalTravelers() {
  (FlyvisOtaState.modalTravelers || []).forEach((pax, idx) => {
    const fnEl = document.getElementById(`pax-input-fname-${idx}`);
    const lnEl = document.getElementById(`pax-input-lname-${idx}`);
    const titleEl = document.getElementById(`pax-input-title-${idx}`);
    const dobEl = document.getElementById(`pax-input-dob-${idx}`);
    const genderEl = document.getElementById(`pax-input-gender-${idx}`);
    const natEl = document.getElementById(`pax-input-nat-${idx}`);
    const passEl = document.getElementById(`pax-input-passport-${idx}`);
    const expEl = document.getElementById(`pax-input-expiry-${idx}`);

    if (fnEl) pax.firstName = fnEl.value.trim();
    if (lnEl) pax.lastName = lnEl.value.trim();
    if (titleEl) pax.title = titleEl.value;
    if (dobEl) pax.dob = dobEl.value;
    if (genderEl) pax.gender = genderEl.value;
    if (natEl) pax.nationality = natEl.value.trim();
    if (passEl) pax.passportNumber = passEl.value.trim().toUpperCase();
    if (expEl) pax.passportExpiry = expEl.value;
  });
}

/**
 * Traveler Details & Identification (Travel Vault & Direct Upload Integration)
 */

function extractCleanPassportNumber(str) {
  if (!str || typeof str !== "string") return "";
  const s = str.trim();
  const m = s.match(/\b([A-Z][0-9]{7,8})\b/i);
  if (m) return m[1].toUpperCase();
  if (/primary|front|page|copy|passport|bio|document|photo|image|scan|file/i.test(s)) {
    return "";
  }
  if (/^[A-Z0-9]{6,12}$/i.test(s)) {
    return s.toUpperCase();
  }
  return "";
}

function previewPaxPassportDoc(index) { return window.FlyvisTraveler?.preview(index); }

function closePaxPassportPreview() {
  const modal = document.getElementById("client-passport-preview-modal");
  if (modal) modal.style.display = "none";
}

function initModalTravelerSection() {
  const user = (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.currentUser) || null;

  // The passport kept in the customer's wallet (js/fv-vault-store.js, 13 Nov 2026). Nothing is read from a shared slot.
  const passportDoc = (window.FlyvoVault && window.FlyvoVault.passportDoc()) || null;
  FlyvisOtaState.vaultPassport = passportDoc;

  // Retrieve user identity and profile details
  const profileName = (user && user.displayName) || (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile && FlyvisAuthState.userProfile.name) || "";
  const userPhone = (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile && FlyvisAuthState.userProfile.phone) || (user && user.phoneNumber) || "";
  const userEmail = (user && user.email) || (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile && FlyvisAuthState.userProfile.email) || "";

  let leadFirst = "";
  let leadLast = "";
  if (profileName) {
    const parts = profileName.trim().split(/\s+/);
    leadFirst = parts[0] || "";
    leadLast = parts.slice(1).join(" ") || "";
  }

  let leadPassportNum = "";
  let leadPassportExp = "";
  if (passportDoc) {
    // Intelligently extract clean passport number: NEVER use document title like "Primary Passport - Front Page"
    leadPassportNum = extractCleanPassportNumber(passportDoc.passportNumber) || 
                      extractCleanPassportNumber(passportDoc.number) ||
                      extractCleanPassportNumber(passportDoc.title) || "";
    leadPassportExp = passportDoc.expiryDate || "";
  }

  const requestedPaxCount = parseInt(FlyvisOtaState.route?.travelers, 10) || 1;

  if (!FlyvisOtaState.modalTravelers || FlyvisOtaState.modalTravelers.length === 0) {
    FlyvisOtaState.modalTravelers = [];

    // Traveler 1 (Lead Passenger)
    FlyvisOtaState.modalTravelers.push({
      id: 1,
      isLead: true,
      ptype: "ADULT",
      title: "Mr",
      firstName: passportDoc?.travelerDetails?.firstName || leadFirst,
      lastName: passportDoc?.travelerDetails?.lastName || leadLast,
      dob: passportDoc?.travelerDetails?.dob || "",
      gender: passportDoc?.travelerDetails?.gender || "",
      nationality: passportDoc?.travelerDetails?.nationality || (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile && FlyvisAuthState.userProfile.nationality) || "",
      passportNumber: leadPassportNum,
      passportExpiry: leadPassportExp,
      docAttachment: passportDoc ? {
        name: passportDoc.fileName || passportDoc.title || "Passport",
        size: passportDoc.fileSize || "",
        fileType: passportDoc.fileType || "pdf",
        isVault: true,
        docId: passportDoc.id,
        storagePath: passportDoc.storagePath || null,
        dataUrl: null
      } : null,
      isVaultFilled: !!passportDoc
    });

    // Additional co-travelers based on the party chosen in the search: adults first, then children, then infants
    const party = (FlyvisOtaState.route && FlyvisOtaState.route.pax) || { adults: requestedPaxCount, children: 0, infants: 0 };
    for (let i = 2; i <= requestedPaxCount; i++) {
      const ptype = i <= party.adults ? "ADULT" : i <= party.adults + party.children ? "CHILD" : (party.infants > 0 ? "INFANT" : "ADULT");
      FlyvisOtaState.modalTravelers.push({
        id: i,
        isLead: false,
        ptype,
        title: ptype === "ADULT" ? "Mr" : "Mstr",
        firstName: "",
        lastName: "",
        dob: "",
        gender: "",
        nationality: "",
        passportNumber: "",
        passportExpiry: "",
        docAttachment: null,
        isVaultFilled: false
      });
    }
  }

  // Update Vault Sync Banner
  const vaultBanner = document.getElementById("modal-vault-sync-banner");
  const vaultTitle = document.getElementById("modal-vault-sync-title");
  const vaultDesc = document.getElementById("modal-vault-sync-desc");
  const vaultBtnText = document.getElementById("vault-fill-btn-text");

  if (passportDoc) {
    if (vaultBanner) {
      vaultBanner.style.display = "flex";
      if (vaultTitle) vaultTitle.textContent = 'Saved passport available';
      if (vaultDesc) vaultDesc.textContent = 'Use saved details or upload a new copy.';
    }
    if (vaultBtnText) vaultBtnText.textContent = "Use saved passport";
  } else {
    if (vaultBanner) vaultBanner.style.display = "none";
    if (vaultBtnText) vaultBtnText.textContent = "Auto-Fill from Vault";
  }

  // Pre-fill contact inputs
  const phoneEl = document.getElementById("modal-contact-phone");
  const emailEl = document.getElementById("modal-contact-email");
  if (phoneEl && (!phoneEl.value || phoneEl.value.trim() === "")) {
    phoneEl.value = userPhone;
  }
  if (emailEl && (!emailEl.value || emailEl.value.trim() === "")) {
    emailEl.value = userEmail;
  }

  renderModalTravelerCards();
}

function renderModalTravelerCards() { return window.FlyvisTraveler?.renderCards(); }

function syncModalPaxField(index,field,value) { return window.FlyvisTraveler?.syncField(index,field,value); }

function addNewCoTravelerModalCard() {
  if (!FlyvisOtaState.modalTravelers) FlyvisOtaState.modalTravelers = [];
  syncDomToModalTravelers();

  const nowParty = window.FlyvisPax.current();
  if (nowParty.adults + nowParty.children >= 9) {
    alert("A booking can have at most 9 travellers who need a seat (adults and children). Infants are added in the search.");
    return;
  }
  const nextIdx = FlyvisOtaState.modalTravelers.length;
  FlyvisOtaState.modalTravelers.push({
    id: nextIdx + 1,
    isLead: false,
    ptype: "ADULT",
    title: "Mr",
    firstName: "",
    lastName: "",
    dob: "",
    gender: "",
    nationality: "",
    passportNumber: "",
    passportExpiry: "",
    docAttachment: null,
    isVaultFilled: false
  });

  FlyvisOtaState.route.travelers = FlyvisOtaState.modalTravelers.length;
  const subTitle = document.getElementById("modal-route-subtitle");
  if (subTitle) {
    subTitle.textContent = `${FlyvisOtaState.route.origName} (${FlyvisOtaState.route.origCode}) → ${FlyvisOtaState.route.destName} (${FlyvisOtaState.route.destCode}) • ${formatDisplayDate(FlyvisOtaState.route.departureDate)} • ${FlyvisOtaState.route.travelers} Traveler${FlyvisOtaState.route.travelers > 1 ? 's' : ''}`;
  }

  renderModalTravelerCards();
  recalculateModalTotals();
}

function removeCoTravelerModalCard(index) {
  if (!FlyvisOtaState.modalTravelers || FlyvisOtaState.modalTravelers.length <= 1) return;
  const removed = FlyvisOtaState.modalTravelers[index];
  const before = window.FlyvisPax.current();
  if (removed && (removed.ptype || "ADULT") === "ADULT" && before.infants > before.adults - 1) {
    alert("Each infant needs an adult. Remove an infant before removing an adult.");
    return;
  }
  syncDomToModalTravelers();

  FlyvisOtaState.modalTravelers.splice(index, 1);
  FlyvisOtaState.modalTravelers.forEach((p, idx) => {
    p.isLead = (idx === 0);
    p.id = idx + 1;
  });

  FlyvisOtaState.route.travelers = FlyvisOtaState.modalTravelers.length;
  const subTitle = document.getElementById("modal-route-subtitle");
  if (subTitle) {
    subTitle.textContent = `${FlyvisOtaState.route.origName} (${FlyvisOtaState.route.origCode}) → ${FlyvisOtaState.route.destName} (${FlyvisOtaState.route.destCode}) • ${formatDisplayDate(FlyvisOtaState.route.departureDate)} • ${FlyvisOtaState.route.travelers} Traveler${FlyvisOtaState.route.travelers > 1 ? 's' : ''}`;
  }

  renderModalTravelerCards();
  recalculateModalTotals();
}

function toggleTravelerVaultFill() { return window.FlyvisTraveler?.restoreVault(); }

function handleModalPaxFileUpload(input,index) { return window.FlyvisTraveler?.upload(input,index); }

function removeModalPaxFile(index) { return window.FlyvisTraveler?.removeFile(index); }

function handleAncillaryToggle(chk) {
  if (!FlyvisOtaState.selectedAncillaries) FlyvisOtaState.selectedAncillaries = [];
  const val = chk.value;
  const name = chk.getAttribute("data-name") || val;
  const price = parseFloat(chk.getAttribute("data-price")) || 0;

  if (chk.checked) {
    FlyvisOtaState.selectedAncillaries.push({ id: val, name, price });
  } else {
    FlyvisOtaState.selectedAncillaries = FlyvisOtaState.selectedAncillaries.filter(a => a.id !== val);
  }

  const count = FlyvisOtaState.selectedAncillaries.length;
  const totalAnc = FlyvisOtaState.selectedAncillaries.reduce((s, a) => s + a.price, 0);

  const badge = document.getElementById("modal-anc-selected-badge");
  if (badge) {
    badge.textContent = count > 0 ? `${count} Added (+₹${totalAnc.toLocaleString('en-IN')})` : "0 Added";
  }

  const row = document.getElementById("modal-anc-row");
  const rowTot = document.getElementById("modal-anc-total");
  if (row && rowTot) {
    if (count > 0 && totalAnc > 0) {
      row.style.display = "flex";
      rowTot.textContent = `+ ₹${totalAnc.toLocaleString('en-IN')}`;
    } else {
      row.style.display = "none";
    }
  }

  recalculateModalTotals();
}

/**
 * Handles radio-button selection from the dynamic per-airline SSR BAGS panel.
 * Replaces any existing bag_ ancillary and recalculates totals.
 */
function handleBaggageSlabChange(radio) {
  if (!FlyvisOtaState.selectedAncillaries) FlyvisOtaState.selectedAncillaries = [];

  // Remove any previous baggage slab
  FlyvisOtaState.selectedAncillaries = FlyvisOtaState.selectedAncillaries.filter(a => !a.id.startsWith('bag_'));

  const val = radio.value;
  const name = radio.getAttribute('data-name') || '';
  const price = parseFloat(radio.getAttribute('data-price')) || 0;

  if (val !== 'bag_none' && val !== 'bag_included' && price > 0) {
    FlyvisOtaState.selectedAncillaries.push({ id: val, name, price });
  }

  const totalAnc = FlyvisOtaState.selectedAncillaries.reduce((s, a) => s + a.price, 0);
  const count = FlyvisOtaState.selectedAncillaries.length;

  const badge = document.getElementById('modal-anc-selected-badge');
  if (badge) badge.textContent = count > 0 ? `${count} Added (+₹${totalAnc.toLocaleString('en-IN')})` : '0 Added';

  const row = document.getElementById('modal-anc-row');
  const rowTot = document.getElementById('modal-anc-total');
  if (row && rowTot) {
    if (count > 0 && totalAnc > 0) {
      row.style.display = 'flex';
      rowTot.textContent = `+ ₹${totalAnc.toLocaleString('en-IN')}`;
    } else {
      row.style.display = 'none';
    }
  }

  recalculateModalTotals();
}

// ═══════════════════════════════════════════════════════════════════════════
// INTERACTIVE SEAT MAP ENGINE (Amadeus /v1/shopping/seatmaps format)
// ═══════════════════════════════════════════════════════════════════════════

/** Currently loaded seat map data */
let _currentSeatMap = null;
let _selectedSeatNum = null;
let _selectedSeatPrice = 0;

/**
 * Toggle seat map panel open/closed when the "Choose Your Seat" row is clicked.
 * Loads the seat map if it hasn't been loaded yet for this flight.
 */
function toggleSeatMapPanel() {
  const panel = document.getElementById('seat-map-panel');
  if (!panel) return;

  const isOpen = panel.style.display !== 'none';
  if (isOpen) {
    panel.style.display = 'none';
    return;
  }

  panel.style.display = 'block';

  // Load seat map if not loaded yet for this flight
  const flight = FlyvisOtaState.selectedFlightForBooking;
  if (flight && (!_currentSeatMap || _currentSeatMap._flightKey !== (flight.flightNum || flight.name))) {
    loadSeatMap(flight);
  }
}

/**
 * Calls the Firebase Cloud Function /api/seatmap and renders the result.
 * Falls back gracefully if the function is unavailable.
 */
async function loadSeatMap(flight) {
  const grid = document.getElementById('seat-map-grid');
  const loading = document.getElementById('seat-map-loading');
  const label = document.getElementById('seat-map-flight-label');

  if (!grid) return;

  const flightKey = flight.flightNum || flight.name;
  if (label) label.textContent = `— ${flight.name} ${flight.flightNum || ''}`;

  // Show loading spinner briefly
  if (loading) loading.style.display = 'block';
  grid.innerHTML = '';

  // ── PHASE 1: Try the Cloud Function (works when Firebase Blaze plan is active)
  // ── PHASE 2: Fall back to in-browser simulation (works right now, Spark plan)
  let seatMapData = null;

  try {
    const res = await fetch('/api/seatmap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        flightId: flight.flightNum || flight.name,
        airline: flight.name,
        flightNum: flight.flightNum,
        route: `${FlyvisOtaState.route.origCode}-${FlyvisOtaState.route.destCode}`
      }),
      signal: AbortSignal.timeout(4000) // 4s timeout; fall back if function unavailable
    });
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) seatMapData = json.data;
    }
  } catch (_) {
    // Cloud Function unavailable (Spark plan or offline) — use browser simulation below
  }

  // In-browser simulation — same deterministic algorithm as the Cloud Function
  if (!seatMapData) {
    seatMapData = _generateBrowserSeatMap(flight.flightNum || flight.name, flight.name);
  }

  if (loading) loading.style.display = 'none';

  _currentSeatMap = seatMapData;
  _currentSeatMap._flightKey = flightKey;
  renderSeatGrid(seatMapData, grid);
}

/**
 * Browser-side seat map simulation — mirrors functions/index.js generateSimulatedSeatMap().
 * Deterministic: same flightId → same layout every time.
 */
function _generateBrowserSeatMap(flightId, airline) {
  // Seeded pseudo-random
  function seededRand(seed) {
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
    return function() { h ^= h << 13; h ^= h >> 17; h ^= h << 5; return (h >>> 0) / 0xFFFFFFFF; };
  }
  const rand = seededRand(String(flightId || airline || 'default'));

  const isWidebody = ['Emirates','Qatar Airways','Etihad','Etihad Airways',
    'Singapore Airlines','British Airways','Lufthansa','Air India','Turkish Airlines'].includes(airline);

  const columns     = isWidebody ? ['A','B','C','D','E','F','G','H','J'] : ['A','B','C','D','E','F'];
  const aisleAfter  = isWidebody ? [2, 5] : [2];
  const totalRows   = isWidebody ? 42 : 32;
  const exitRows    = isWidebody ? [11, 30] : [12, 13];
  const bulkheadRows = [1, 2];
  const wingsStart  = isWidebody ? 15 : 10;
  const wingsEnd    = isWidebody ? 32 : 22;

  const PRICES = { EXIT_ROW: 850, BULKHEAD: 600, W: 350, A: 350, M: 0, DEFAULT: 350 };

  const seats = [];
  for (let row = 1; row <= totalRows; row++) {
    for (let ci = 0; ci < columns.length; ci++) {
      const col = columns[ci];
      const seatNum = `${row}${col}`;
      const isExitRow   = exitRows.includes(row);
      const isBulkhead  = bulkheadRows.includes(row);

      let posChar = 'M';
      if (ci === 0 || ci === columns.length - 1) posChar = 'W';
      else if (aisleAfter.some(a => ci === a || ci === a + 1)) posChar = 'A';

      const characteristics = [posChar];
      if (isExitRow)  characteristics.push('EXIT_ROW', 'EXTRA_LEGROOM');
      if (isBulkhead) characteristics.push('BULKHEAD');
      if (row <= 5)                        characteristics.push('FRONT_ZONE');
      if (row > totalRows - 8)             characteristics.push('REAR_ZONE');
      if (row >= wingsStart && row <= wingsEnd) characteristics.push('WING_ZONE');

      const roll = rand();
      const availability = roll < 0.38 ? 'OCCUPIED' : roll < 0.42 ? 'BLOCKED' : 'AVAILABLE';

      let price = PRICES.DEFAULT;
      if (isExitRow)       price = PRICES.EXIT_ROW;
      else if (isBulkhead) price = PRICES.BULKHEAD;
      else if (posChar === 'W' || posChar === 'A') price = PRICES.W;
      else                 price = 0;

      seats.push({
        number: seatNum, row, column: col,
        availability, characteristicList: characteristics,
        travelerPricing: [{ price: { total: String(price), currency: 'INR' } }],
        position: posChar, isExitRow, isBulkhead
      });
    }
  }

  return {
    type: 'seatmap', id: flightId,
    aircraft: { code: isWidebody ? '77W' : '320' },
    class: 'ECONOMY', columns, aisleAfter, totalRows,
    decks: [{
      deckType: 'MAIN',
      deckConfiguration: {
        width: columns.length, length: totalRows,
        startSeatRow: 1, endSeatRow: totalRows,
        exitRowsX: exitRows,
        startWingsX: wingsStart, endWingsX: wingsEnd
      },
      facilities: exitRows.map(r => ({ code: 'EX', rowEnd: r, rowStart: r, description: 'EXIT' })),
      seats
    }]
  };
}


/**
 * Renders the interactive seat grid from Amadeus deck data.
 * Columns: e.g. A B C | D E F (narrow-body) or A B C | D E F G | H J (wide-body)
 */
function renderSeatGrid(seatMapData, container) {
  const deck = (seatMapData.decks || [])[0];
  if (!deck) { container.innerHTML = '<div style="color:#94A3B8; font-size:12px; padding:10px;">No seat data available.</div>'; return; }

  const columns = seatMapData.columns || ['A','B','C','D','E','F'];
  const aisleAfter = seatMapData.aisleAfter || [2];
  const totalRows = seatMapData.totalRows || 32;
  const startRow = (deck.deckConfiguration && deck.deckConfiguration.startSeatRow) || 1;
  const exitRows = (deck.deckConfiguration && deck.deckConfiguration.exitRowsX) || [12, 13];
  const wingsStart = (deck.deckConfiguration && deck.deckConfiguration.startWingsX) || 10;
  const wingsEnd = (deck.deckConfiguration && deck.deckConfiguration.endWingsX) || 22;

  // Build seat lookup map for quick access
  const seatIndex = {};
  (deck.seats || []).forEach(s => { seatIndex[s.number] = s; });

  // Build column header row
  const colHeaderCells = columns.map((col, ci) => {
    const isAisleRight = aisleAfter.includes(ci);
    return `<div style="width:28px; text-align:center; font-size:9px; font-weight:800; color:#94A3B8; margin-right:${isAisleRight ? '16px' : '2px'};">${col}</div>`;
  }).join('');

  let html = `
    <div style="display:inline-flex; align-items:center; gap:0; margin-bottom:6px; padding-left:32px;">
      ${colHeaderCells}
    </div>
  `;

  // Build each row
  for (let row = startRow; row <= totalRows; row++) {
    const isExitRow = exitRows.includes(row);
    const isWingRow = row >= wingsStart && row <= wingsEnd;

    if (isExitRow) {
      html += `<div style="display:flex; align-items:center; gap:4px; margin:4px 0; font-size:9px; font-weight:700; color:#3B82F6;">
        <span style="width:28px; text-align:right; padding-right:4px; color:#94A3B8;">${row}</span>
        <span>— EXIT ROW — Extra Legroom ——————————————————————</span>
      </div>`;
    }

    const seatCells = columns.map((col, ci) => {
      const seatNum = `${row}${col}`;
      const seatData = seatIndex[seatNum] || {};
      const chars = seatData.characteristicList || [];
      const avail = seatData.availability || 'AVAILABLE';
      const isExitSeat = chars.includes('EXIT_ROW') || chars.includes('EXTRA_LEGROOM');
      const isBulkhead = chars.includes('BULKHEAD');
      const isAisleRight = aisleAfter.includes(ci);

      // Seat price
      let seatPrice = 0;
      if (seatData.travelerPricing && seatData.travelerPricing[0] && seatData.travelerPricing[0].price) {
        seatPrice = parseFloat(seatData.travelerPricing[0].price.total) || 0;
      }

      // Colors
      let bg, border, cursor, title;
      if (avail === 'OCCUPIED' || avail === 'BLOCKED') {
        bg = '#E2E8F0'; border = '#CBD5E1'; cursor = 'not-allowed'; title = 'Occupied';
      } else if (seatNum === _selectedSeatNum) {
        bg = '#ffe38f'; border = '#F59E0B'; cursor = 'pointer'; title = `Selected: ${seatNum}`;
      } else if (isExitSeat) {
        bg = '#BFDBFE'; border = '#60A5FA'; cursor = 'pointer'; title = `${seatNum} — Exit Row / Extra Legroom${seatPrice > 0 ? ' (+₹'+seatPrice+')' : ''}`;
      } else if (isBulkhead) {
        bg = '#DDD6FE'; border = '#A78BFA'; cursor = 'pointer'; title = `${seatNum} — Bulkhead${seatPrice > 0 ? ' (+₹'+seatPrice+')' : ''}`;
      } else {
        bg = '#22C55E'; border = '#16A34A'; cursor = 'pointer'; title = `${seatNum}${seatPrice > 0 ? ' (+₹'+seatPrice+')' : ' (Free to pick)'}`;
      }

      const clickHandler = (avail === 'OCCUPIED' || avail === 'BLOCKED')
        ? ''
        : `onclick="selectSeat('${seatNum}', ${JSON.stringify(chars).replace(/"/g, "'")}, ${seatPrice})"`;

      const seatEl = `<div ${clickHandler}
        title="${title}"
        style="width:28px; height:22px; background:${bg}; border:1px solid ${border}; border-radius:4px; cursor:${cursor}; display:flex; align-items:center; justify-content:center; font-size:8px; font-weight:700; color:#fff; text-shadow:0 1px 2px rgba(0,0,0,0.3); margin-right:${isAisleRight ? '16px' : '2px'}; transition:transform 0.1s, box-shadow 0.1s; flex-shrink:0;"
        onmouseover="if(this.style.cursor!=='not-allowed'){this.style.transform='scale(1.15)';this.style.boxShadow='0 2px 6px rgba(0,0,0,0.2)';}"
        onmouseout="this.style.transform='';this.style.boxShadow='';"
      >${col}</div>`;

      return seatEl;
    }).join('');

    // Row badge
    const rowZone = row <= 6 ? 'F' : (isWingRow ? 'W' : 'R');
    html += `<div style="display:inline-flex; align-items:center; gap:0; margin-bottom:2px;">
      <div style="width:28px; text-align:right; padding-right:4px; font-size:9px; font-weight:700; color:#94A3B8; flex-shrink:0;">${row}</div>
      ${seatCells}
      <div style="margin-left:4px; font-size:8px; color:#CBD5E1;">${rowZone}</div>
    </div>`;
  }

  container.innerHTML = html;
}

/**
 * Called when a user clicks an available seat in the grid.
 * Highlights the selected seat, updates the selection bar, and updates pricing.
 */
function selectSeat(seatNum, characteristics, price) {
  _selectedSeatNum = seatNum;
  _selectedSeatPrice = price || 0;

  // Determine position label
  const isExitRow = characteristics.includes('EXIT_ROW') || characteristics.includes('EXTRA_LEGROOM');
  const isBulkhead = characteristics.includes('BULKHEAD');
  const posChar = characteristics.find(c => c === 'W' || c === 'A' || c === 'M') || '';
  const posLabel = posChar === 'W' ? 'Window' : posChar === 'A' ? 'Aisle' : posChar === 'M' ? 'Middle' : '';
  const typeLabel = isExitRow ? 'Exit Row / Extra Legroom' : isBulkhead ? 'Bulkhead' : posLabel;

  // Update hidden inputs (used by booking submission)
  const seatSpecific = document.getElementById('modal-seat-specific');
  if (seatSpecific) seatSpecific.value = seatNum;
  const seatZone = document.getElementById('modal-seat-zone');
  if (seatZone) seatZone.value = characteristics.includes('FRONT_ZONE') ? 'front' : characteristics.includes('REAR_ZONE') ? 'back' : 'wing';

  // Update selection bar
  const bar = document.getElementById('seat-map-selection-bar');
  const lbl = document.getElementById('seat-selected-label');
  const priceLbl = document.getElementById('seat-selected-price');
  if (bar) bar.style.display = 'block';
  if (lbl) lbl.textContent = `${seatNum}${typeLabel ? ' — ' + typeLabel : ''}`;
  if (priceLbl) priceLbl.textContent = price > 0 ? `+₹${price.toLocaleString('en-IN')}` : 'Included (free pick)';

  // Update the "Choose Your Seat" label summary
  const summaryLbl = document.getElementById('seat-map-summary-label');
  if (summaryLbl) summaryLbl.textContent = `${seatNum} — ${typeLabel || 'Economy'}${price > 0 ? ' • +₹'+price.toLocaleString('en-IN') : ' • Free'}`;

  // Update seat ancillary price in the total
  const seatChk = document.getElementById('chk-anc-seat');
  if (seatChk) {
    seatChk.setAttribute('data-price', String(price));
    seatChk.setAttribute('data-name', `Seat ${seatNum}${typeLabel ? ' (' + typeLabel + ')' : ''}`);
    if (!seatChk.checked) {
      seatChk.checked = true;
      handleAncillaryToggle(seatChk);
    } else {
      // Update existing ancillary entry
      const found = (FlyvisOtaState.selectedAncillaries || []).find(a => a.id === 'seat_preferred');
      if (found) { found.price = price; found.name = seatChk.getAttribute('data-name'); }
      recalculateModalTotals();
    }
  }

  // Update seat preference state
  FlyvisOtaState.seatPreference = { type: posLabel.toLowerCase() || 'any', zone: 'any', specificSeat: seatNum };

  // Re-render the grid to show the new selected seat highlighted
  if (_currentSeatMap) {
    const grid = document.getElementById('seat-map-grid');
    if (grid) renderSeatGrid(_currentSeatMap, grid);
  }
}

// Stubs kept for backward compatibility (old buttons no longer shown but referenced in old data)
function setSeatPreference(type) {
  if (!FlyvisOtaState.seatPreference) FlyvisOtaState.seatPreference = { type: 'window', zone: 'front', specificSeat: '' };
  FlyvisOtaState.seatPreference.type = type;
}
function updateSeatZone(zone) {
  if (!FlyvisOtaState.seatPreference) FlyvisOtaState.seatPreference = { type: 'window', zone: 'front', specificSeat: '' };
  FlyvisOtaState.seatPreference.zone = zone;
}
function updateSpecificSeat(seat) {
  if (!FlyvisOtaState.seatPreference) FlyvisOtaState.seatPreference = { type: 'window', zone: 'front', specificSeat: '' };
  FlyvisOtaState.seatPreference.specificSeat = (seat || '').trim().toUpperCase();
}

function handlePointsSliderChange(val) {
  const pts = parseInt(val) || 0;
  FlyvisOtaState.pointsBurn.points = pts;
  
  const rate = 1.0; // 1:1 for premium cards
  const pointsCashVal = Math.round(pts * rate);
  FlyvisOtaState.pointsBurn.cashValue = pointsCashVal;

  const sliderValLabel = document.getElementById("modal-points-slider-val");
  const cashValLabel = document.getElementById("modal-points-cash-val");
  const pointsDiscLabel = document.getElementById("modal-points-discount");

  if (sliderValLabel) sliderValLabel.textContent = `${pts.toLocaleString('en-IN')} Points Selected`;
  if (cashValLabel) cashValLabel.textContent = `- ₹${pointsCashVal.toLocaleString('en-IN')}`;
  if (pointsDiscLabel) pointsDiscLabel.textContent = `- ₹${pointsCashVal.toLocaleString('en-IN')}`;

  recalculateModalTotals();
}

function recalculateModalTotals() {
  const flight = FlyvisOtaState.selectedFlightForBooking;
  if (!flight) return;

  const fin = computeFlightFintechPrice(flight.basePrice);
  const baseFare = fin.grossPrice;
  const pointsDiscount = FlyvisOtaState.pointsBurn.cashValue || 0;
  const ancTotal = (FlyvisOtaState.selectedAncillaries || []).reduce((sum, a) => sum + (a.price || 0), 0);

  const finalTotal = Math.max(0, baseFare - pointsDiscount + ancTotal);

  const elBase = document.getElementById("modal-base-fare");
  const elPts = document.getElementById("modal-points-discount");
  const elTotal = document.getElementById("modal-final-total");
  const payBtnText = document.getElementById("btn-pay-text");

  if (elBase) elBase.textContent = `₹${baseFare.toLocaleString('en-IN')}`;
  if (elPts) elPts.textContent = `- ₹${pointsDiscount.toLocaleString('en-IN')}`;
  if (elTotal) elTotal.textContent = `₹${finalTotal.toLocaleString('en-IN')}`;
  if (payBtnText) payBtnText.textContent = `Pay ₹${finalTotal.toLocaleString('en-IN')} & Confirm Booking`;
}

function closeBookingModal() {
  const modal = document.getElementById("ota-booking-modal");
  if (modal) modal.style.display = "none";
}

function newBookingReference() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(10);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  return Array.from(bytes, b => chars[b % chars.length]).join("");
}

// ===== Post-booking add-on request =====
// Not opened from any page as of 2026-11-03. It never invents booking details: without a real booking
// reference it does nothing, and it doesn't claim a request was sent to the team (nothing is sent yet).
let activePostBookingRef = null;
let activePostBookingRoute = "";

function openPostBookingAncModal(bookingId, routeStr) {
  if (!bookingId) return;
  activePostBookingRef = bookingId;
  activePostBookingRoute = routeStr || "";
  const sub = document.getElementById("post-anc-booking-subtitle");
  if (sub) sub.textContent = `Booking: ${activePostBookingRef}${activePostBookingRoute ? ' • ' + activePostBookingRoute : ''}`;
  
  const m = document.getElementById("ota-post-booking-ancillary-modal");
  if (m) m.style.display = "flex";
}

function closePostBookingAncModal() {
  const m = document.getElementById("ota-post-booking-ancillary-modal");
  if (m) m.style.display = "none";
}

function submitPostBookingAncillaryRequest() {
  if (!activePostBookingRef) {
    alert("We couldn't find the booking for this request. Please open it again from My Flights.");
    return;
  }
  const selectedBoxes = document.querySelectorAll('input[name="post_anc_item"]:checked');
  if (selectedBoxes.length === 0) {
    alert("Please select at least one ancillary service to request.");
    return;
  }

  const items = [];
  selectedBoxes.forEach(box => {
    items.push({
      type: box.value,
      name: box.getAttribute("data-name"),
      details: "Customer requested post-booking add-on",
      status: "Pending Quote"
    });
  });

  const notes = document.getElementById("post-anc-notes")?.value || "Customer requested post-booking add-on";
  const user = (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.currentUser) || null;
  const travelerName = (user && user.displayName) || (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile && FlyvisAuthState.userProfile.name) || "Primary Traveller";
  const userPhone = (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile && FlyvisAuthState.userProfile.phone) || "";

  const randomSuffix = Math.floor(10 + Math.random() * 89);
  const ancRef = `${activePostBookingRef}-${randomSuffix}`;
  const now = new Date();
  const slaDeadline = new Date(now.getTime() + 30 * 60 * 1000).toISOString();

  const newOrder = {
    id: Date.now(),
    ancillaryRef: ancRef,
    bookingRef: activePostBookingRef,
    provider: "AMGS",
    status: "AWAITING_MANUAL_REVIEW",
    routingReason: "not_supported",
    currency: "INR",
    manualSlaDeadline: slaDeadline,
    isOverdue: false,
    createdAt: now.toISOString(),
    ancillaryTotal: null,
    serviceCharge: null,
    platformFee: null,
    payable: null,
    customer: travelerName,
    phone: userPhone,
    email: (user && user.email) || "",
    route: activePostBookingRoute,
    airline: "",
    pnr: "",   // the team adds the real PNR; never invented here
    notes: notes,
    items: items
  };

  try {
    let list = [];
    const raw = localStorage.getItem("flyvis_post_booking_ancillaries");
    if (raw) list = JSON.parse(raw);
    list.unshift(newOrder);
    localStorage.setItem("flyvis_post_booking_ancillaries", JSON.stringify(list));
  } catch (e) {}

  closePostBookingAncModal();
  alert(`Request noted (reference ${ancRef}). To make sure the team sees it, please also send this reference and the services you want through Contact.`);
}

function executeNativeBooking() {
  const flight = FlyvisOtaState.selectedFlightForBooking;
  if (!flight) return;

  syncDomToModalTravelers();

  // Never create a booking without an account (it would only live in this browser).
  if (!flyvoSignedInUser()) { flyvoAskSignIn(() => executeNativeBooking()); return; }
  const user = flyvoSignedInUser();
  const vaultPass = (window.FlyvoVault && window.FlyvoVault.passportDoc()) || null;

  const leadPax = (FlyvisOtaState.modalTravelers && FlyvisOtaState.modalTravelers[0]) || null;
  if (!leadPax || (!leadPax.firstName && !leadPax.lastName)) {
    alert("Please enter Lead Passenger First and Last Name before confirming.");
    goToBookingStep(2);
    return;
  }

  const contactPhone = (document.getElementById("modal-contact-phone")?.value || "").trim();
  const contactEmail = (document.getElementById("modal-contact-email")?.value || "").trim();

  // Save to Travel Vault & Profile if checked
  const chkSaveVault = document.getElementById("modal-chk-save-vault");
  if (chkSaveVault && chkSaveVault.checked) {
    try {
      // The passport copy and details go to the customer's account (never to this device's storage).
      if (window.FlyvoVault) window.FlyvoVault.saveFromBooking(leadPax);

      if (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile) {
        if (contactPhone) FlyvisAuthState.userProfile.phone = contactPhone;
        if (leadPax.firstName || leadPax.lastName) FlyvisAuthState.userProfile.name = `${leadPax.firstName} ${leadPax.lastName}`.trim();
        if (leadPax.nationality) FlyvisAuthState.userProfile.nationality = leadPax.nationality;
        if (user) {
          localStorage.setItem("flyvis_user_profile_" + user.uid, JSON.stringify(FlyvisAuthState.userProfile));
        }
      }
    } catch (vErr) {
      console.warn("Vault sync notice:", vErr);
    }
  }

  const paxCount = (FlyvisOtaState.modalTravelers && FlyvisOtaState.modalTravelers.length) || 1;
  const leadFullName = `${leadPax.title || 'Mr'} ${leadPax.firstName} ${leadPax.lastName}`.trim();
  const nowIso = new Date().toISOString();

  const passengerList = [];
  const documents = [];

  FlyvisOtaState.modalTravelers.forEach((pax, idx) => {
    const isLead = (idx === 0);
    const fullName = `${pax.title || 'Mr'} ${pax.firstName || 'Traveller'} ${pax.lastName || (isLead ? 'Lead' : (idx + 1))}`.trim();
    const pNum = pax.passportNumber || (isLead && vaultPass && vaultPass.passportNumber) || "On File";
    const pExp = pax.passportExpiry || (isLead && vaultPass && vaultPass.expiryDate) || "";

    passengerList.push({
      id: `pax_${idx + 1}`,
      type: pax.ptype === "CHILD" ? "CHILD" : pax.ptype === "INFANT" ? "INFANT" : "ADULT",
      title: pax.title || "Mr",
      name: fullName,
      firstName: pax.firstName || `Traveller ${idx + 1}`,
      lastName: pax.lastName || (isLead ? "Lead" : "Guest"),
      passportNumber: pNum,
      passportExpiry: pExp,
      nationality: pax.nationality || "",
      dob: pax.dob || "",
      gender: pax.gender || "",
      isLead: isLead,
      seat: "Auto Web Check-in (Window/Aisle preferred)"
    });

    if (pax.docAttachment || (isLead && pNum)) {
      documents.push({
        id: `doc_${idx + 1}`,
        paxName: fullName,
        type: "Passport",
        title: `Passport - ${pNum}`,
        number: pNum,
        expiry: pExp,
        issuingCountry: pax.nationality || "",
        source: pax.docAttachment ? (pax.docAttachment.isVault ? "Travel Vault Synced" : "Directly Uploaded") : "Travel Vault Synced",
        fileName: pax.docAttachment ? pax.docAttachment.name : `Passport_${pNum}.pdf`,
        fileData: pax.docAttachment ? pax.docAttachment.dataUrl : null,
        vaultDocId: (pax.docAttachment && (pax.docAttachment.vaultDocId || pax.docAttachment.docId)) || null,
        status: "Attached",
        uploadedAt: nowIso
      });
    }
  });

  // Same total the payment page showed: fare x travellers + extras + Smart Booking fee (no credits spent yet).
  const totals = flyvoCheckoutTotals();
  if (!totals) { alert("We couldn't work out the price for this flight. Please choose the flight again."); return; }
  const ancTotal = totals.ancTotal;
  const finalTotal = totals.total;

  // No PNR is created here: the real one is entered by the team once the airline ticket is bought.
  // Booking reference: 10 random letters/digits from the browser's secure generator, so two customers
  // can't get the same reference (Firestore refuses a second booking with an existing id).
  const bookingId = "BKNG-" + newBookingReference();

  const isDomestic = totals.eligibility.isDomestic;   // same airport list as the Smart Booking rules

  const selectedMethod = FlyvisOtaState.selectedPaymentMethod || "upi";
  const paymentMethodLabel = selectedMethod === "card" ? "Credit / Debit Card" : (selectedMethod === "netbanking" ? "Net Banking" : "UPI Instant Clearance");

  const bookingPayload = {
    id: bookingId,
    userId: (user && user.uid) || null,
    bookingId: bookingId,
    supplierSearch: "Google Flights",
    supplierIssued: "Flyvo",
    source: "WEB",
    // No PNR yet: the customer has secured today's fare and Flyvo books the ticket at the best moment.
    // The real PNR is entered by the team in the admin when the ticket is bought.
    pnr: "",
    ticketingStatus: "Pending",
    fareSecured: totals.fareTotal,   // the fare for all travellers (no fee, no extras): what Flyvo must book
    isUnviewed: true,
    bookingDate: nowIso,
    paymentStatus: "Paid & Confirmed",
    paymentMethod: paymentMethodLabel,
    status: "Awaiting booking",
    statusDetail: "Fare secured. Flyvo books it at the best moment.",
    owner: "Flyvo Direct",
    summary: `${FlyvisOtaState.route.origCode}-${FlyvisOtaState.route.destCode} | ${formatDisplayDate(FlyvisOtaState.route.departureDate)} | ${paxCount} Pax`,
    route: `${FlyvisOtaState.route.origCode} → ${FlyvisOtaState.route.destCode}`,
    origin: FlyvisOtaState.route.origCode,
    destination: FlyvisOtaState.route.destCode,
    travelDate: FlyvisOtaState.route.departureDate,
    travelDateDisplay: formatDisplayDate(FlyvisOtaState.route.departureDate),
    deadline: "Confirmed",
    isOverdue: false,
    passengerName: leadFullName.toUpperCase(),
    passengerList: passengerList,
    documents: documents,
    passportNumber: leadPax.passportNumber || '',
    passportExpiry: leadPax.passportExpiry || '',
    nationality: leadPax.nationality || 'India (IND)',
    hasPassportAttached: true,
    amount: finalTotal,              // everything the customer pays, including any Smart Booking fee
    currency: "INR",
    airType: isDomestic ? "Domestic" : "International",
    customer: leadFullName,
    phone: contactPhone || userPhone || "Not Provided",
    email: contactEmail || (user && user.email) || "Not Provided",
    airline: flight.name,
    flightNumber: flight.flightNumber || flight.flightNum || "",
    paxCount: totals.travellers,
    cabin: FlyvisOtaState.route.cabinClass.toUpperCase(),
    ancillaries: FlyvisOtaState.selectedAncillaries || [],
    fareBreakdown: {
      baseFare: totals.fareTotal,
      farePerTraveller: totals.unit,
      travellers: totals.travellers,
      pointsDiscount: 0,
      ancillaries: FlyvisOtaState.selectedAncillaries || [],
      ancillariesTotal: ancTotal,
      smartBookingFee: totals.fee.amount,
      totalPayable: finalTotal
    },
    // Smart Booking (Zaid, 25 Nov 2026). The server works out credits itself and never trusts these numbers for money.
    smartBooking: {
      applies: totals.fee.applies,
      kind: totals.fee.kind,
      fee: totals.fee.amount,
      feePaise: Math.round(totals.fee.amount * 100),
      sharePercent: totals.fee.sharePercent,
      bookByDays: totals.eligibility.hardStopLossDays
    },
    // Step 5 (booking engine): the exact flight + fare the customer confirmed, and whether to book at once
    // (Book now) or watch the price (Smart Booking) until 14 days (international) / 7 days (domestic) before departure.
    lockedFare: FlyvisOtaState.lockedFare || null,
    bookingPlan: (function () { const e = evaluatePriceLockEligibility(FlyvisOtaState.route, FlyvisOtaState.rawFlights); return { mode: e.isEligible ? 'watch' : 'instant', reason: e.status, bookByDays: e.hardStopLossDays, leadDaysAtPayment: e.leadDays }; })()
  };

  // Persist a small user-owned summary before any network request or large document write.
  const bookingSavedLocally = window.FlyvisBookings?.record(bookingPayload, user, flight, FlyvisOtaState.route) || false;

  // 1. Dual-Sync: Save to Firestore
  if (typeof db !== 'undefined') {
    try {
      db.collection('flight_bookings').doc(bookingId).set(bookingPayload).catch(() => {
        if (window.FlyvisBookings) return db.collection('flight_bookings').doc(bookingId).set(window.FlyvisBookings.summary(bookingPayload), { merge: true });
      }).catch(() => console.warn('Booking summary sync unavailable. The browser copy is retained.'));
    } catch (e) {}
  }

  // Firestore is the only booking store. (The old copy to server.py's unprotected
  // /api/flight-bookings JSON file was removed on 2026-11-03.)

  // My Flights uses the account-scoped summary saved above.

  // 4. Transition to Step 4 (Confirmed Success Screen)
  const step1 = document.getElementById("booking-step-1");
  const step2 = document.getElementById("booking-step-2");
  const step3 = document.getElementById("booking-step-3");
  const stepConf = document.getElementById("booking-step-confirmed");
  const wizardBar = document.getElementById("booking-wizard-steps-bar");
  const backBtn = document.getElementById("modal-step-back-btn");

  if (step1) step1.style.display = "none";
  if (step2) step2.style.display = "none";
  if (step3) step3.style.display = "none";
  if (wizardBar) wizardBar.style.display = "none";
  if (backBtn) backBtn.style.display = "none";

  const pnrEl = document.getElementById("conf-pnr-val");
  const bRefEl = document.getElementById("conf-booking-id");
  const itinEl = document.getElementById("conf-itinerary-desc");
  const delEl = document.getElementById("conf-delivery-note");

  if (pnrEl) pnrEl.textContent = 'Awaiting confirmation';
  if (bRefEl) bRefEl.textContent = bookingId;
  if (itinEl) {
    itinEl.innerHTML = `
      <div style="font-weight:800; color:#0D1B2A; margin-bottom:4px;">
        ${FlyvisOtaState.route.origName} (${FlyvisOtaState.route.origCode}) &rarr; ${FlyvisOtaState.route.destName} (${FlyvisOtaState.route.destCode})
      </div>
      <div><strong>Date:</strong> ${formatDisplayDate(FlyvisOtaState.route.departureDate)} &bull; <strong>Flight:</strong> ${flight.name}</div>
      <div><strong>Travelers:</strong> ${leadFullName} ${paxCount > 1 ? `(+${paxCount - 1} companion)` : ''}</div>
      <div><strong>Booking Total:</strong> ₹${finalTotal.toLocaleString('en-IN')} via ${paymentMethodLabel}</div>
    `;
  }
  if (delEl) {
    delEl.textContent = bookingSavedLocally ? 'Your booking record is saved in My Flights. Payment verification and airline ticket confirmation are still pending.' : 'This browser could not save your booking record. Keep your booking reference and contact Flyvo to confirm its status.';
  }

  if (stepConf) stepConf.style.display = "block";
  const modalBody = document.querySelector("#ota-booking-modal .ota-modal-body");
  if (modalBody) modalBody.scrollTop = 0;
}

function executeWhatsAppBookingFromModal() {
  return executeNativeBooking();
}

function setTrackerMode(mode) {
  FlyvisOtaState.trackerMode = mode === "notify_confirm" ? "notify_confirm" : "auto_book";
  const tabAuto = document.getElementById("tracker-tab-autobook");
  const tabNotify = document.getElementById("tracker-tab-notify");
  const notifyFields = document.getElementById("alert-notify-fields");
  const submitBtn = document.getElementById("alert-submit-btn");
  if (tabAuto) {
    tabAuto.style.borderColor = mode === "auto_book" ? "#2E7D7E" : "#CBD5E1";
    tabAuto.style.backgroundColor = mode === "auto_book" ? "#F0FDF4" : "#FFFFFF";
  }
  if (tabNotify) {
    tabNotify.style.borderColor = mode === "notify_confirm" ? "#2E7D7E" : "#CBD5E1";
    tabNotify.style.backgroundColor = mode === "notify_confirm" ? "#F0FDF4" : "#FFFFFF";
  }
  if (notifyFields) notifyFields.style.display = mode === "notify_confirm" ? "block" : "none";
  if (submitBtn) submitBtn.textContent = "Save plan preview";
}

/**
 * Handle switching between 'exact' flight tracking and 'any_nonstop' route tracking
 * Integrates Pitfall #1: Midnight Departure defense (toggle checkbox vs exact flight warning)
 */
function handleFlightMatchChange(mode) {
  const excludeToggle = document.getElementById("lbl-exclude-midnight-toggle");
  const exactWarning = document.getElementById("alert-exact-midnight-warning");
  const exactMsg = document.getElementById("alert-exact-midnight-msg");
  const midnightBox = document.getElementById("alert-midnight-filter-box");
  const routePill = document.getElementById("alert-route-pill");

  const flt = FlyvisOtaState.alertFlightTarget;
  const orig = FlyvisOtaState.route?.origCode || 'DEL';
  const dest = FlyvisOtaState.route?.destCode || 'DXB';
  const depDate = FlyvisOtaState.route?.departureDate || '2026-10-28';

  if (mode === "any_nonstop") {
    if (routePill) routePill.textContent = `Any Non-Stop • ${orig} → ${dest}`;
    if (excludeToggle) excludeToggle.style.display = "flex";
    if (exactWarning) exactWarning.style.display = "none";
    if (midnightBox) midnightBox.style.display = "block";
  } else {
    // Exact Flight Mode
    if (flt) {
      if (routePill) routePill.textContent = `${flt.name || flt.airline} • ${orig} → ${dest}`;
      const times = (flt.departureTime || "").split("–").map(s => s.trim());
      const depTime = times[0] || flt.departureTime;
      const midInfo = getMidnightDepartureInfo(depTime, depDate);
      if (midInfo) {
        if (excludeToggle) excludeToggle.style.display = "none";
        if (exactWarning) exactWarning.style.display = "block";
        if (exactMsg) {
          exactMsg.innerHTML = `<strong>${midInfo.humanWarning}</strong><div style="margin-top:3px; color:#78350F;">Auto-booking will lock in this exact early morning flight. Make sure you arrange airport travel for the preceding evening (${midInfo.previousDateFormatted}).</div>`;
        }
        if (midnightBox) midnightBox.style.display = "block";
      } else {
        if (excludeToggle) excludeToggle.style.display = "none";
        if (exactWarning) exactWarning.style.display = "none";
        if (midnightBox) midnightBox.style.display = "none";
      }
    } else {
      if (routePill) routePill.textContent = `${orig} → ${dest}`;
      if (excludeToggle) excludeToggle.style.display = "flex";
      if (exactWarning) exactWarning.style.display = "none";
      if (midnightBox) midnightBox.style.display = "block";
    }
  }

  // Synchronize dynamic ancillary pricing tags and TCOT calculation
  if (typeof updateModalTcotCalculation === "function") {
    updateModalTcotCalculation();
  }
}

// --- NOMADIQ-STYLE FLIGHT PREFERENCES & AI AUTO-BOOK CONTROLLER ---
function getAirlineMetadata(name) {
  if (typeof AIRLINE_INFO !== 'undefined' && AIRLINE_INFO[name]) {
    return {
      code: AIRLINE_INFO[name].code,
      bg: AIRLINE_INFO[name].color,
      color: AIRLINE_INFO[name].textColor || '#ffffff'
    };
  }
  return {
    code: (name || 'FL').substring(0, 2).toUpperCase(),
    bg: '#2E7D7E',
    color: '#ffffff'
  };
}

FlyvisOtaState.nomadiqPreferences = {
  departureSlot: "any",
  departureSlots: ["any"],
  stops: "no_preference",
  airline: "all",
  cabin: "economy",
  baggageKg: 15,
  requireProtectedConnections: true,
  priceDriftTolerance: "strict_0"
};

// ============================================================================
// STEP 2 PROGRESSIVE PREFERENCES STEPPER & COMPONENT CARDS CONTROLLER
// ============================================================================

const NomadiqPrefStepper = {
  maxUnlocked: 4, // All 4 cards unlocked in the single-frame 2x2 dashboard layout
  slotAngles: {
    any: 0,
    early_morning: 51.43,
    morning: 102.86,
    afternoon: 154.29,
    evening: 205.71,
    night: 257.14,
    midnight: 308.57
  },
  slotLabels: {
    any: { title: "Any Time", sub: "All Departures (24h)" },
    early_morning: { title: "Early Morning", sub: "04:00 AM - 08:00 AM" },
    morning: { title: "Morning", sub: "08:00 AM - 12:00 PM" },
    afternoon: { title: "Afternoon", sub: "12:00 PM - 04:00 PM" },
    evening: { title: "Evening", sub: "04:00 PM - 08:00 PM" },
    night: { title: "Night", sub: "08:00 PM - 11:59 PM" },
    midnight: { title: "Midnight", sub: "12:00 AM - 04:00 AM" }
  },

  init() {
    this.maxUnlocked = 4;
    // Sync roulette with current departure slot
    const curSlot = (FlyvisOtaState.nomadiqPreferences?.departureSlots?.[0]) ||
                    (FlyvisOtaState.nomadiqPreferences?.departureSlot) || 'any';
    this.updateChronoNeedle(curSlot);

    // Sync luggage scale with current baggage
    const curBaggage = FlyvisOtaState.nomadiqPreferences?.baggageKg ?? 15;
    this.updateScaleUI(curBaggage);

    this.refreshCardsUI();
  },

  unlockStep(stepNum) {
    if (stepNum > this.maxUnlocked) {
      this.maxUnlocked = Math.min(4, stepNum);
      const card = document.getElementById(`pref-step-card-${this.maxUnlocked}`);
      if (card) {
        card.classList.remove('is-locked');
        card.classList.add('is-unlocked', 'just-unlocked');
        setTimeout(() => card.classList.remove('just-unlocked'), 700);
      }
    }
    this.refreshCardsUI();
  },

  refreshCardsUI() {
    for (let i = 1; i <= 4; i++) {
      const card = document.getElementById(`pref-step-card-${i}`);
      const statusEl = document.getElementById(`pref-status-${i}`);
      if (!card) continue;

      if (i <= this.maxUnlocked) {
        card.classList.remove('is-locked');
        card.classList.add('is-unlocked');
        if (statusEl && statusEl.classList.contains('locked')) {
          statusEl.className = 'pref-card-status active';
          statusEl.innerHTML = '● In Progress';
        }
      } else {
        card.classList.add('is-locked');
        card.classList.remove('is-unlocked', 'is-active');
        if (statusEl) {
          statusEl.className = 'pref-card-status locked';
          statusEl.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg> Locked';
        }
      }
    }

    const scanBtn = document.getElementById('btn-step2-scan-flights');
    if (scanBtn) {
      if (this.maxUnlocked >= 4) {
        scanBtn.classList.remove('is-locked');
        scanBtn.classList.add('is-ready');
      } else {
        scanBtn.classList.add('is-locked');
        scanBtn.classList.remove('is-ready');
      }
    }
  },

  markCardComplete(stepNum, summaryText) {
    const statusEl = document.getElementById(`pref-status-${stepNum}`);
    if (statusEl) {
      statusEl.className = 'pref-card-status complete';
      statusEl.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg> ${escapeHtml(summaryText)}`;
    }
    const card = document.getElementById(`pref-step-card-${stepNum}`);
    if (card) {
      card.classList.add('is-complete');
    }
  },

  updateChronoNeedle(slotKey) {
    this.syncSlotsUI(slotKey);
  },

  syncSlotsUI(lastClickedSlot) {
    const activeSlots = FlyvisOtaState.nomadiqPreferences?.departureSlots || ['any'];
    const isAny = activeSlots.includes('any') || activeSlots.length === 0;
    const allSlots = ['any', 'early_morning', 'morning', 'afternoon', 'evening', 'night', 'midnight'];

    // 1. Update Pie Wedges and Marker styling on Clock Face
    allSlots.forEach(s => {
      const wedge = document.getElementById(`clock-sector-${s}`);
      const node = document.getElementById(`chrono-node-${s}`);
      const isLit = isAny ? (s === 'any') : activeSlots.includes(s);

      if (wedge) {
        if (isLit) wedge.classList.add('active');
        else wedge.classList.remove('active');
      }
      if (node) {
        if (isLit) node.classList.add('active');
        else node.classList.remove('active');
      }
    });

    // 2. Rotate Needle to active/latest slot
    const targetSlot = isAny ? 'any' : (lastClickedSlot && activeSlots.includes(lastClickedSlot) ? lastClickedSlot : activeSlots[activeSlots.length - 1]);
    const needle = document.getElementById('chrono-needle');
    const angle = this.slotAngles[targetSlot] !== undefined ? this.slotAngles[targetSlot] : 0;
    if (needle) {
      needle.style.transform = `rotate(${angle}deg)`;
    }

    // 3. Update the clean written text below clock
    const titleEl = document.getElementById('chrono-hub-title');
    const subEl = document.getElementById('chrono-hub-sub');

    if (isAny) {
      if (titleEl) titleEl.textContent = 'Any Time';
      if (subEl) subEl.textContent = 'All Departures (24h)';
      this.markCardComplete(1, 'Any Time');
    } else if (activeSlots.length === 1) {
      const slot = activeSlots[0];
      const info = this.slotLabels[slot] || this.slotLabels.any;
      if (titleEl) titleEl.textContent = info.title;
      if (subEl) subEl.textContent = info.sub;
      this.markCardComplete(1, info.title);
    } else {
      if (titleEl) titleEl.textContent = `${activeSlots.length} Windows Selected`;
      const slotNames = activeSlots.map(s => this.slotLabels[s]?.title || s);
      if (subEl) subEl.textContent = slotNames.join(', ');
      this.markCardComplete(1, `${activeSlots.length} Windows Selected`);
    }
  },

  updateScaleUI(kg) {
    [0, 15, 25].forEach(k => {
      const card = document.getElementById(`lbl-pref-bag-${k}`);
      if (card) {
        const box = card.querySelector('.hangar-check-box') || card.querySelector('.bag-tier-check-bubble');
        const radio = card.querySelector('input[type="radio"]');
        if (k === kg) {
          card.classList.add('active');
          if (radio) radio.checked = true;
          if (box) {
            box.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>';
          }
        } else {
          card.classList.remove('active');
          if (radio) radio.checked = false;
          if (box) box.innerHTML = '';
        }
      }
    });
  }
};

function selectChronoSlot(slotKey) {
  setNomadiqDepartureTime(slotKey);
  NomadiqPrefStepper.updateChronoNeedle(slotKey);
  const info = NomadiqPrefStepper.slotLabels[slotKey] || NomadiqPrefStepper.slotLabels.any;
  NomadiqPrefStepper.markCardComplete(1, info.title);
  NomadiqPrefStepper.unlockStep(2);
}

function selectRunwayStop(stopsKey) {
  setNomadiqStops(stopsKey);
  const stopLabels = {
    no_preference: "Any Routing",
    nonstop: "Direct Non-Stop",
    "1stop": "1 Stop",
    "2plus": "2+ Stops"
  };
  NomadiqPrefStepper.markCardComplete(2, stopLabels[stopsKey] || "Stops Set");
  NomadiqPrefStepper.unlockStep(3);
}

function onAirlineChosen(airlineName) {
  toggleNomadiqAirline(airlineName);
  const selectedAirlines = FlyvisOtaState.nomadiqPreferences?.airlines || [];
  let summary = "All Airlines";
  if (selectedAirlines.length === 1) summary = selectedAirlines[0];
  else if (selectedAirlines.length > 1) summary = `${selectedAirlines.length} Airlines`;
  NomadiqPrefStepper.markCardComplete(3, summary);
  NomadiqPrefStepper.unlockStep(4);
}

function selectDigitalBaggage(kg) {
  setNomadiqBaggage(kg);
  NomadiqPrefStepper.updateScaleUI(kg);
  const bagLabels = { 0: '7kg Cabin Only', 15: '15kg Standard', 25: '25kg+ Heavy' };
  NomadiqPrefStepper.markCardComplete(4, bagLabels[kg] || `${kg}kg Baggage`);
  NomadiqPrefStepper.unlockStep(4);
}

function setNomadiqDepartureTime(slotKey) {
  if (!FlyvisOtaState.nomadiqPreferences) FlyvisOtaState.nomadiqPreferences = {};
  
  if (!Array.isArray(FlyvisOtaState.nomadiqPreferences.departureSlots)) {
    const existing = FlyvisOtaState.nomadiqPreferences.departureSlot;
    FlyvisOtaState.nomadiqPreferences.departureSlots = (existing && existing !== 'any') ? [existing] : ['any'];
  }
  
  let slotsList = FlyvisOtaState.nomadiqPreferences.departureSlots;
  
  if (slotKey === 'any') {
    FlyvisOtaState.nomadiqPreferences.departureSlots = ['any'];
    FlyvisOtaState.nomadiqPreferences.departureSlot = 'any';
  } else {
    const anyIdx = slotsList.indexOf('any');
    if (anyIdx >= 0) slotsList.splice(anyIdx, 1);
    
    const idx = slotsList.indexOf(slotKey);
    if (idx >= 0) {
      slotsList.splice(idx, 1);
    } else {
      slotsList.push(slotKey);
    }
    
    if (slotsList.length === 0) {
      FlyvisOtaState.nomadiqPreferences.departureSlots = ['any'];
      FlyvisOtaState.nomadiqPreferences.departureSlot = 'any';
    } else {
      FlyvisOtaState.nomadiqPreferences.departureSlot = slotsList.length === 1 ? slotsList[0] : slotsList.join(',');
    }
  }

  const activeSlots = FlyvisOtaState.nomadiqPreferences.departureSlots;
  const allSlots = ['any', 'midnight', 'early_morning', 'morning', 'afternoon', 'evening', 'night'];
  allSlots.forEach(slot => {
    const el = document.getElementById(`nomadiq-dep-${slot}`);
    if (el) {
      if (activeSlots.includes(slot)) {
        el.classList.add('active');
      } else {
        el.classList.remove('active');
      }
    }
  });

  try {
    if (typeof filterFlights === 'function') filterFlights();
  } catch(e) {}
}

function setNomadiqStops(stopsKey) {
  if (!FlyvisOtaState.nomadiqPreferences) FlyvisOtaState.nomadiqPreferences = {};
  FlyvisOtaState.nomadiqPreferences.stops = stopsKey;
  const stopKeys = ['no_preference', 'nonstop', '1stop', '2plus'];
  stopKeys.forEach(k => {
    const el = document.getElementById(`nomadiq-stop-${k}`);
    if (el) {
      if (k === stopsKey) {
        el.classList.add('active');
      } else {
        el.classList.remove('active');
      }
    }
  });
}

function toggleNomadiqAirline(airlineName) {
  if (!FlyvisOtaState.nomadiqPreferences) FlyvisOtaState.nomadiqPreferences = {};
  if (!Array.isArray(FlyvisOtaState.nomadiqPreferences.airlines)) {
    FlyvisOtaState.nomadiqPreferences.airlines = [];
  }

  if (airlineName === 'all') {
    FlyvisOtaState.nomadiqPreferences.airlines = [];
    FlyvisOtaState.nomadiqPreferences.airline = 'all';
  } else {
    const list = FlyvisOtaState.nomadiqPreferences.airlines;
    const idx = list.indexOf(airlineName);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.push(airlineName);
    }
    FlyvisOtaState.nomadiqPreferences.airline = list.length === 1 ? list[0] : (list.length === 0 ? 'all' : 'multiple');
  }

  updateNomadiqAirlinesList();
}

function setNomadiqAirline(airlineName) {
  toggleNomadiqAirline(airlineName);
}

function setNomadiqCabin(cabinKey) {
  if (!FlyvisOtaState.nomadiqPreferences) FlyvisOtaState.nomadiqPreferences = {};
  FlyvisOtaState.nomadiqPreferences.cabin = cabinKey;
  ['economy', 'premium_economy', 'business'].forEach(c => {
    const el = document.getElementById(`nomadiq-cabin-${c}`);
    if (el) {
      if (c === cabinKey) {
        el.classList.add('active');
      } else {
        el.classList.remove('active');
      }
    }
  });
}

function setNomadiqBaggage(kg) {
  if (!FlyvisOtaState.nomadiqPreferences) FlyvisOtaState.nomadiqPreferences = {};
  FlyvisOtaState.nomadiqPreferences.baggageKg = kg;
  [0, 15, 25].forEach(k => {
    const lbl = document.getElementById(`lbl-pref-bag-${k}`);
    if (lbl) {
      const box = lbl.querySelector('.hangar-check-box') || lbl.querySelector('.bag-tier-check-bubble');
      const radio = lbl.querySelector('input[type="radio"]');
      if (k === kg) {
        lbl.classList.add('active');
        if (radio) radio.checked = true;
        if (box) {
          box.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>';
        }
      } else {
        lbl.classList.remove('active');
        if (radio) radio.checked = false;
        if (box) box.innerHTML = '';
      }
    }
  });
}

function toggleSafeguardTile() {
  const chk = document.getElementById('nomadiq-chk-protected-conn');
  const tile = document.getElementById('nomadiq-chk-protected-conn-tile');
  const box = document.getElementById('safeguard-check-box');
  if (chk) {
    chk.checked = !chk.checked;
    FlyvisOtaState.nomadiqPreferences.requireProtectedConnections = chk.checked;
    if (chk.checked) {
      if (tile) tile.classList.add('active');
      if (box) box.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>';
    } else {
      if (tile) tile.classList.remove('active');
      if (box) box.innerHTML = '';
    }
  }
}

function handleFunnelTopBack() {
  if (window.FlyvisFlightChoice?.handleBack()) return;
  const curStep = FlyvisOtaState.currentFunnelStep || 2;
  if (curStep > 1) {
    goToFunnelStep(curStep - 1);
  } else {
    goToFunnelStep(1);
  }
}

function updateNomadiqAirlinesList() {
  const container = document.getElementById('nomadiq-airlines-container');
  if (!container) return;

  const rawFlights = FlyvisOtaState.rawFlights || [];
  let uniqueAirlineMap = new Map();
  if (Array.isArray(rawFlights) && rawFlights.length > 0) {
    rawFlights.forEach(f => {
      if (f.name && !uniqueAirlineMap.has(f.name)) {
        uniqueAirlineMap.set(f.name, f);
      }
    });
  }

  // Fallback defaults so the airline filter is never empty
  if (uniqueAirlineMap.size === 0) {
    ["IndiGo", "Air India", "Air India Express", "Akasa Air", "SpiceJet", "Emirates"].forEach(name => {
      uniqueAirlineMap.set(name, { name });
    });
  }

  const selectedAirlines = Array.isArray(FlyvisOtaState.nomadiqPreferences?.airlines)
    ? FlyvisOtaState.nomadiqPreferences.airlines
    : (FlyvisOtaState.nomadiqPreferences?.airline && FlyvisOtaState.nomadiqPreferences.airline !== 'all' ? [FlyvisOtaState.nomadiqPreferences.airline] : []);

  const isAll = selectedAirlines.length === 0;

  const AIRLINE_LOGOS = {
    "Emirates": "assets/brand/airlines/emirates.png",
    "Qatar Airways": "assets/brand/airlines/qatar.png",
    "Singapore Airlines": "assets/brand/airlines/singapore.png",
    "IndiGo": "assets/brand/airlines/indigo.png",
    "Vistara": "assets/brand/airlines/vistara.png",
    "Air India": "assets/brand/airlines/airindia.png",
    "Etihad Airways": "assets/brand/airlines/etihad.png",
    "Etihad": "assets/brand/airlines/etihad.png",
    "Turkish Airlines": "assets/brand/airlines/turkish.png"
  };

  let html = `
    <!-- Master Toggle: All Airlines -->
    <div class="hangar-hero-card ${isAll ? 'active' : ''}" onclick="onAirlineChosen('all')" title="Select all airlines">
      <div class="hangar-hero-left">
        <div class="hangar-hero-icon-bubble">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3">
            <path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.3c.4-.2.6-.6.5-1.1z"/>
          </svg>
        </div>
        <span class="hangar-hero-title">All Airlines</span>
      </div>
      <div class="hangar-check-box">
        ${isAll ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
      </div>
    </div>

    <!-- Carrier Grid (2 Columns, Idea 1) -->
    <p class="pref-airline-count">${uniqueAirlineMap.size} airlines available${uniqueAirlineMap.size > 6 ? ' · Scroll to see all' : ''}</p>
    <div class="hangar-carriers-grid" tabindex="0" role="group" aria-label="Available airlines">
  `;

  uniqueAirlineMap.forEach((flight, name) => {
    const isSelected = selectedAirlines.includes(name);
    const meta = getAirlineMetadata(name);
    const logoSrc = AIRLINE_LOGOS[name];

    const badgeHtml = `<div class="hangar-carrier-badge" style="background:${meta.bg}; color:${meta.color};">${meta.code}</div>`;
    const codeGuess = String((flight && (flight.code || flight.airlineCode)) || (String((flight && (flight.flightNumber || flight.number)) || '').match(/^[A-Z0-9]{2}/) || [''])[0] || '').toUpperCase();
    const codeLogo = /^[A-Z0-9]{2}$/.test(codeGuess) ? `assets/brand/airlines/${codeGuess}.png` : '';
    const logoHtml = logoSrc
      ? `<img src="${logoSrc}" alt="${escapeHtml(name)}" class="hangar-carrier-img" />`
      : (codeLogo
        ? `<img src="${codeLogo}" alt="${escapeHtml(name)}" class="hangar-carrier-img" onerror="this.outerHTML=decodeURIComponent('${encodeURIComponent(badgeHtml)}')" />`
        : badgeHtml);

    html += `
      <div class="hangar-carrier-tile ${isSelected ? 'active' : ''}" onclick="onAirlineChosen('${name.replace(/'/g, "\\'")}')">
        <div class="hangar-carrier-left">
          ${logoHtml}
          <span class="hangar-carrier-name">${escapeHtml(name)}</span>
        </div>
        <div class="hangar-check-box">
          ${isSelected ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
        </div>
      </div>
    `;
  });

  html += `</div>`;
  container.innerHTML = html;
}

function updateNomadiqDeparturePrices() {
  const rawFlights = FlyvisOtaState.rawFlights || [];
  const slotBuckets = {
    midnight: [],      // 00:00 - 03:59
    early_morning: [], // 04:00 - 07:59
    morning: [],       // 08:00 - 11:59
    afternoon: [],     // 12:00 - 15:59
    evening: [],       // 16:00 - 19:59
    night: []          // 20:00 - 23:59
  };

  if (Array.isArray(rawFlights)) {
    rawFlights.forEach(f => {
      const timeStr = f.departure || f.depTime || "00:00";
      const hour = parseInt(timeStr.split(':')[0], 10) || 0;
      const price = Number(f.basePrice) || 0;
      if (price <= 0) return;

      if (hour >= 0 && hour < 4) slotBuckets.midnight.push(price);
      else if (hour >= 4 && hour < 8) slotBuckets.early_morning.push(price);
      else if (hour >= 8 && hour < 12) slotBuckets.morning.push(price);
      else if (hour >= 12 && hour < 16) slotBuckets.afternoon.push(price);
      else if (hour >= 16 && hour < 20) slotBuckets.evening.push(price);
      else slotBuckets.night.push(price);
    });
  }

  Object.entries(slotBuckets).forEach(([slot, prices]) => {
    const priceEl = document.getElementById(`nomadiq-price-${slot}`);
    if (priceEl) {
      if (prices.length > 0) {
        const minPrice = Math.min(...prices);
        priceEl.textContent = `₹${minPrice.toLocaleString('en-IN')}`;
        priceEl.style.color = '#059669';
        priceEl.style.fontWeight = '800';
      } else {
        priceEl.textContent = 'No flights';
        priceEl.style.color = '#94A3B8';
        priceEl.style.fontWeight = '600';
      }
    }
  });

  // Also sync center hub price
  const curSlot = (FlyvisOtaState.nomadiqPreferences?.departureSlots?.[0]) ||
                  (FlyvisOtaState.nomadiqPreferences?.departureSlot) || 'any';
  if (typeof NomadiqPrefStepper !== 'undefined' && NomadiqPrefStepper.updateChronoNeedle) {
    NomadiqPrefStepper.updateChronoNeedle(curSlot);
  }
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * LOOK-TO-BOOK RATIO & GUARANTEED LOCKED FARE ELIGIBILITY ENGINE
 * 
 * Rules:
 * 1. Supplier API Look-to-Book Ratio Protection:
 *    - All price searching, comparison, and 24/7 background tracking are performed
 *      via Google Flights (zero look-to-book quota consumption).
 *    - Supplier B2B API is reserved strictly for single-click execution.
 * 2. Guaranteed Locked Fare Policy:
 *    - The fare is locked at today's rate.
 *    - If prices drop: AI auto-books the dip, locking in savings for user & Flyvo margin.
 *    - If prices rise: Flyvo absorbs 100% of the loss ("takes the damage") and delivers
 *      the ticket at the originally locked fare.
 * 3. Advance Purchase Lead Time Thresholds:
 *    - Domestic India: Smart Booking from 14 days before departure (Zaid, 25 Nov 2026).
 *    - International / Gulf: Smart Booking from 21 days before departure (Zaid, 25 Nov 2026).
 *    - Closer than that: Book now, booked right away after payment, no Smart Booking fee.
 * 4. Multi-Carrier Route Rule:
 *    - Dynamic price drops require >= 2 competing carriers.
 *    - Routes flown by a single airline: booked right away after payment.
 * 5. Latest booking day (Zaid, 25 Nov 2026): 14 days before departure for international, 7 days for domestic.
 *    If no dip occurs by then, the engine books.
 * ═══════════════════════════════════════════════════════════════════════════
 */
function evaluatePriceLockEligibility(routeInfo, availableFlights) {
  const route = routeInfo || FlyvisOtaState.route || {};
  const origCode = String(route.origCode || 'DEL').toUpperCase();
  const destCode = String(route.destCode || 'DXB').toUpperCase();
  const departureDate = route.departureDate || '';

  const isDomestic = !isInternationalRoute(origCode, destCode);
  // Zaid, 25 Nov 2026: Smart Booking is sold from 21 days before departure for international flights and
  // 14 days for domestic ones; the booking engine books by 14 days (international) or 7 days (domestic) before
  // departure at the latest. Closer than that (or a route we can't watch) = Book now: booked as soon as the
  // customer pays, with no Smart Booking fee. Must match functions_py/booking_engine.py (book_by_days).
  const minLeadDays = isDomestic ? 14 : 21;
  const recommendedLeadDays = isDomestic ? 21 : 35;
  const hardStopLossDays = isDomestic ? 7 : 14; // latest booking day, in days before departure

  let leadDays = 0;
  let depDateObj = null;
  let stopLossDateObj = null;
  let stopLossDateFormatted = '';

  if (departureDate && /^\d{4}-\d{2}-\d{2}$/.test(departureDate)) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    depDateObj = new Date(departureDate + 'T00:00:00');
    const diffMs = depDateObj.getTime() - today.getTime();
    leadDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    stopLossDateObj = new Date(depDateObj.getTime() - hardStopLossDays * 24 * 60 * 60 * 1000);
    stopLossDateFormatted = stopLossDateObj.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  // Multi-carrier competition check
  const flights = Array.isArray(availableFlights) && availableFlights.length > 0
    ? availableFlights
    : (FlyvisOtaState.rawFlights || FlyvisOtaState.filteredFlights || []);

  const carriers = new Set();
  flights.forEach(f => {
    if (f && f.name) carriers.add(f.name.trim());
  });
  const carrierCount = carriers.size;
  const isMonopoly = carrierCount === 1;
  const singleCarrierName = isMonopoly ? Array.from(carriers)[0] : null;

  // Surge window check
  const isSurgeWindow = leadDays < minLeadDays;

  // Eligibility evaluation
  let status = 'ELIGIBLE'; // 'ELIGIBLE' | 'SURGE_WINDOW' | 'MONOPOLY_ROUTE' | 'INVALID_DATE'
  let isEligible = true;
  let title = '';
  let reason = '';
  let actionRecommendation = '';

  if (leadDays <= 0) {
    status = 'INVALID_DATE';
    isEligible = false;
    title = 'Past or Immediate Departure';
    reason = 'The selected departure date is in the past or today. Dynamic price locking is unavailable.';
    actionRecommendation = 'Select an upcoming travel date.';
  } else if (isSurgeWindow) {
    status = 'SURGE_WINDOW';
    isEligible = false;
    title = 'Your flight is soon, so we’ll book it right away';
    reason = `Your flight is ${leadDays} day${leadDays === 1 ? '' : 's'} away. Our predictions show fares rarely fall this close to departure, so we’ll book your ticket as soon as you pay, at today’s fare.`;
    actionRecommendation = 'We book your ticket as soon as you pay.';
  } else if (isMonopoly) {
    status = 'MONOPOLY_ROUTE';
    isEligible = false;
    title = 'Single-Carrier Sector Notice';
    reason = `Only ${singleCarrierName || 'one airline'} flies this route, so we’ll book your ticket right away after you pay, at today’s fare.`;
    actionRecommendation = 'Instant booking is recommended to secure the current published tariff.';
  } else {
    status = 'ELIGIBLE';
    isEligible = true;
    title = 'Guaranteed Locked Fare Active';
    reason = `Fare locked at today's price. We watch the fare and book your ticket by ${stopLossDateFormatted} (${hardStopLossDays} days before departure) at the latest. If the fare rises, Flyvo covers the difference. You never pay more than today's fare.`;
    actionRecommendation = 'Enable AI Auto-Book to monitor 24/7 without price risk.';
  }

  return {
    isEligible,
    status,
    isDomestic,
    leadDays,
    minLeadDays,
    recommendedLeadDays,
    hardStopLossDays,
    stopLossDateFormatted,
    isMonopoly,
    carrierCount,
    singleCarrierName,
    title,
    reason,
    actionRecommendation
  };
}

function handleNomadiqInstantCheckout() {
  closePriceAlertModal();
  let targetIdx = 0;
  if (FlyvisOtaState.alertFlightTarget && FlyvisOtaState.filteredFlights) {
    const idx = FlyvisOtaState.filteredFlights.findIndex(f =>
      f === FlyvisOtaState.alertFlightTarget ||
      (f.flightNum && f.flightNum === FlyvisOtaState.alertFlightTarget.flightNum)
    );
    if (idx >= 0) targetIdx = idx;
  }
  openFlightBookingModal(targetIdx);
}

function renderNomadiqEligibilityBanner() {
  const bannerEl = document.getElementById("nomadiq-eligibility-banner");
  const submitBtn = document.getElementById("nomadiq-submit-btn");
  const submitLabel = document.getElementById("nomadiq-submit-label");
  if (!bannerEl) return;

  const eligibility = evaluatePriceLockEligibility(FlyvisOtaState.route, FlyvisOtaState.filteredFlights);
  const targetFlight = FlyvisOtaState.alertFlightTarget;
  const baseFare = targetFlight ? Number(targetFlight.basePrice) : Number(getLowestBaseFare());
  if (!Number.isFinite(baseFare) || baseFare <= 0) {
    bannerEl.innerHTML = `<div role="status" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 18px;color:#334155;">${LIVE_FARES_UNAVAILABLE_TEXT}</div>`;
    if (submitBtn) submitBtn.disabled = true;
    if (submitLabel) submitLabel.textContent = "Live fares unavailable";
    return;
  }
  if (submitBtn) submitBtn.disabled = false;

  if (eligibility.isEligible) {
    bannerEl.innerHTML = `
      <div style="background: #F0FDFA; border: 1.5px solid #99F6E4; border-radius: 12px; padding: 14px 18px; box-shadow: 0 1px 3px rgba(15, 118, 110, 0.06);">
        <div style="display: flex; align-items: flex-start; gap: 12px;">
          <div style="width: 36px; height: 36px; border-radius: 9px; background: #2E7D7E; color: #FFFFFF; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
          </div>
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
              <strong style="font-size: 14px; font-weight: 800; color: #0F766E;">Guaranteed Locked Fare Active &bull; Departs in ${eligibility.leadDays} Days</strong>
              <span style="font-size: 10.5px; font-weight: 800; background: #CCFBF1; color: #0F766E; padding: 3px 9px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.3px;">100% Price Protection</span>
            </div>
            <p style="font-size: 12px; color: #115E59; margin: 5px 0 10px; line-height: 1.5;">
              Fare locked at <strong>₹${baseFare.toLocaleString('en-IN')}</strong>. We watch the fare and book your ticket by ${eligibility.stopLossDateFormatted} (${eligibility.hardStopLossDays} days before departure) at the latest. If the fare rises, <strong>Flyvo covers 100% of the difference</strong>. You never pay more than today's fare.
            </p>
            <div style="display: flex; align-items: center; gap: 16px; font-size: 11px; font-weight: 700; color: #0F766E; flex-wrap: wrap;">
              <span style="display: inline-flex; align-items: center; gap: 5px;">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                Today's fare, locked
              </span>
              <span style="display: inline-flex; align-items: center; gap: 5px;">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                Competitive Route (${eligibility.carrierCount} Airlines)
              </span>
              <span style="display: inline-flex; align-items: center; gap: 5px;">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                Booked by ${eligibility.stopLossDateFormatted}
              </span>
            </div>
          </div>
        </div>
      </div>
    `;

    if (submitLabel) submitLabel.textContent = "Lock Fare & Enable Auto-Book";
    if (submitBtn) {
      submitBtn.onclick = submitNomadiqFlightPreferences;
      submitBtn.style.background = "#2E7D7E";
      submitBtn.style.color = "#FFFFFF";
    }
  } else if (eligibility.status === 'SURGE_WINDOW') {
    bannerEl.innerHTML = `
      <div style="background: #FFFBEB; border: 1.5px solid #ffe38f; border-radius: 12px; padding: 14px 18px; box-shadow: 0 1px 3px rgba(217, 119, 6, 0.06);">
        <div style="display: flex; align-items: flex-start; gap: 12px;">
          <div style="width: 36px; height: 36px; border-radius: 9px; background: #D97706; color: #FFFFFF; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </div>
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
              <strong style="font-size: 14px; font-weight: 800; color: #92400E;">Departs in ${eligibility.leadDays} days &bull; We book your ticket right away</strong>
              <span style="font-size: 10.5px; font-weight: 800; background: #FEF3C7; color: #92400E; padding: 3px 9px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.3px;">Instant Booking Recommended</span>
            </div>
            <p style="font-size: 12px; color: #78350F; margin: 5px 0 10px; line-height: 1.5;">
              Your flight is soon, so we'll book it right away. Our predictions show fares rarely fall this close to departure.
            </p>
            <div style="font-size: 11.5px; font-weight: 700; color: #92400E; background: #FEF9C3; padding: 8px 12px; border-radius: 8px; border: 1px solid #ffe38f; line-height: 1.45;">
              Flyvo's price lock is for flights ${eligibility.minLeadDays} or more days away. This flight will be booked at ₹${baseFare.toLocaleString('en-IN')} as soon as you pay.
            </div>
          </div>
        </div>
      </div>
    `;

    if (submitLabel) submitLabel.textContent = `Instant Checkout at ₹${baseFare.toLocaleString('en-IN')}`;
    if (submitBtn) {
      submitBtn.onclick = handleNomadiqInstantCheckout;
      submitBtn.style.background = "#D97706";
      submitBtn.style.color = "#FFFFFF";
    }
  } else if (eligibility.status === 'MONOPOLY_ROUTE') {
    bannerEl.innerHTML = `
      <div style="background: #F8FAFC; border: 1.5px solid #CBD5E1; border-radius: 12px; padding: 14px 18px;">
        <div style="display: flex; align-items: flex-start; gap: 12px;">
          <div style="width: 36px; height: 36px; border-radius: 9px; background: #475569; color: #FFFFFF; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          </div>
          <div style="flex: 1;">
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
              <strong style="font-size: 14px; font-weight: 800; color: #1E293B;">Single-Carrier Sector Notice &bull; Fixed Tariff Route</strong>
              <span style="font-size: 10.5px; font-weight: 800; background: #E2E8F0; color: #334155; padding: 3px 9px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.3px;">Non-Dynamic Sector</span>
            </div>
            <p style="font-size: 12px; color: #475569; margin: 5px 0 10px; line-height: 1.5;">
              This route is served exclusively by <strong>${eligibility.singleCarrierName || 'one carrier'}</strong> without competing airlines. Single-carrier sectors operate on fixed non-dynamic tariffs with zero historical downward fare adjustments.
            </p>
            <div style="font-size: 11.5px; font-weight: 700; color: #334155; background: #F1F5F9; padding: 8px 12px; border-radius: 8px; line-height: 1.45;">
              Instant booking is recommended to secure the current published tariff of ₹${baseFare.toLocaleString('en-IN')} before seats in this fare class sell out.
            </div>
          </div>
        </div>
      </div>
    `;

    if (submitLabel) submitLabel.textContent = `Instant Checkout at ₹${baseFare.toLocaleString('en-IN')}`;
    if (submitBtn) {
      submitBtn.onclick = handleNomadiqInstantCheckout;
      submitBtn.style.background = "#0D1B2A";
      submitBtn.style.color = "#FFFFFF";
    }
  } else {
    bannerEl.innerHTML = "";
    if (submitLabel) submitLabel.textContent = "Lock Fare & Enable Auto-Book";
    if (submitBtn) submitBtn.onclick = submitNomadiqFlightPreferences;
  }
}

function openPriceAlertModal() {
  try {
    const modal = document.getElementById("ota-price-alert-modal");
    if (!modal) {
      console.warn("Modal #ota-price-alert-modal not found in DOM");
      return;
    }
    const routePill = document.getElementById("alert-route-pill");
    const dateEl = document.getElementById("pref-departure-date");

    FlyvisOtaState.alertFlightTarget = null;

    if (FlyvisOtaState.route) {
      if (routePill) {
        const orig = FlyvisOtaState.route.origCity || FlyvisOtaState.route.origCode || 'Delhi';
        const dest = FlyvisOtaState.route.destCity || FlyvisOtaState.route.destCode || 'Dubai';
        routePill.textContent = `${orig} – ${dest}`;
      }
      if (dateEl && FlyvisOtaState.route.departureDate) {
        try {
          const d = new Date(FlyvisOtaState.route.departureDate + 'T00:00:00');
          dateEl.textContent = d.toLocaleDateString('en-GB', { month: 'long', day: 'numeric', year: 'numeric' });
        } catch (e) {
          dateEl.textContent = FlyvisOtaState.route.departureDate;
        }
      }
    }

    // Reset to Nomadiq defaults
    setNomadiqDepartureTime('any');
    setNomadiqStops('no_preference');
    setNomadiqAirline('all');
    setNomadiqCabin('economy');
    setNomadiqBaggage(15);

    try { updateNomadiqDeparturePrices(); } catch (pe) { console.warn("Prices error:", pe); }
    try { updateNomadiqAirlinesList(); } catch (ae) { console.warn("Airlines error:", ae); }
    try { renderNomadiqEligibilityBanner(); } catch (ee) { console.warn("Eligibility banner error:", ee); }

    modal.style.setProperty("display", "flex", "important");
  } catch (err) {
    console.error("Error in openPriceAlertModal:", err);
    const m = document.getElementById("ota-price-alert-modal");
    if (m) m.style.setProperty("display", "flex", "important");
  }
}

function openFlightSpecificAlertModal(idx) {
  try {
    const flight = FlyvisOtaState.filteredFlights ? FlyvisOtaState.filteredFlights[idx] : null;
    FlyvisOtaState.alertFlightTarget = flight;

    const modal = document.getElementById("ota-price-alert-modal");
    if (!modal) return;
    const routePill = document.getElementById("alert-route-pill");
    const dateEl = document.getElementById("pref-departure-date");

    if (FlyvisOtaState.route) {
      if (routePill) {
        const orig = FlyvisOtaState.route.origCity || FlyvisOtaState.route.origCode || 'Delhi';
        const dest = FlyvisOtaState.route.destCity || FlyvisOtaState.route.destCode || 'Dubai';
        routePill.textContent = flight ? `${flight.name} • ${orig} – ${dest}` : `${orig} – ${dest}`;
      }
      if (dateEl && FlyvisOtaState.route.departureDate) {
        try {
          const d = new Date(FlyvisOtaState.route.departureDate + 'T00:00:00');
          dateEl.textContent = d.toLocaleDateString('en-GB', { month: 'long', day: 'numeric', year: 'numeric' });
        } catch (e) {
          dateEl.textContent = FlyvisOtaState.route.departureDate;
        }
      }
    }

    // Pre-select flight's specific parameters
    if (flight && flight.name) setNomadiqAirline(flight.name);

    if (flight) {
      const timeStr = flight.departure || flight.depTime || "00:00";
      const hour = parseInt(timeStr.split(':')[0], 10) || 0;
      if (hour >= 0 && hour < 4) setNomadiqDepartureTime('midnight');
      else if (hour >= 4 && hour < 8) setNomadiqDepartureTime('early_morning');
      else if (hour >= 8 && hour < 12) setNomadiqDepartureTime('morning');
      else if (hour >= 12 && hour < 16) setNomadiqDepartureTime('afternoon');
      else if (hour >= 16 && hour < 20) setNomadiqDepartureTime('evening');
      else setNomadiqDepartureTime('night');

      const stopsLower = String(flight.stops || "").toLowerCase();
      if (stopsLower.includes("non") || stopsLower.includes("direct")) setNomadiqStops('nonstop');
      else if (stopsLower.includes("1")) setNomadiqStops('1stop');
      else setNomadiqStops('2plus');
    }

    try { updateNomadiqDeparturePrices(); } catch (pe) {}
    try { updateNomadiqAirlinesList(); } catch (ae) {}
    try { renderNomadiqEligibilityBanner(); } catch (ee) {}

    modal.style.setProperty("display", "flex", "important");
  } catch (err) {
    console.error("Error in openFlightSpecificAlertModal:", err);
    const m = document.getElementById("ota-price-alert-modal");
    if (m) m.style.setProperty("display", "flex", "important");
  }
}

function closePriceAlertModal() {
  const modal = document.getElementById("ota-price-alert-modal");
  if (modal) modal.style.setProperty("display", "none", "important");
}

// Global window bindings
window.openPriceAlertModal = openPriceAlertModal;
window.openFlightSpecificAlertModal = openFlightSpecificAlertModal;
window.closePriceAlertModal = closePriceAlertModal;
window.evaluatePriceLockEligibility = evaluatePriceLockEligibility;
window.renderNomadiqEligibilityBanner = renderNomadiqEligibilityBanner;
window.handleNomadiqInstantCheckout = handleNomadiqInstantCheckout;
window.setNomadiqDepartureTime = setNomadiqDepartureTime;
window.setNomadiqStops = setNomadiqStops;
window.setNomadiqAirline = setNomadiqAirline;
window.setNomadiqCabin = setNomadiqCabin;
window.setNomadiqBaggage = setNomadiqBaggage;

function submitNomadiqFlightPreferences() {
  const route = FlyvisOtaState.route || {};
  const from = String(route.origCode || "").toUpperCase();
  const to = String(route.destCode || "").toUpperCase();
  const date = String(route.departureDate || "");
  const travelers = Math.max(1, Number.parseInt(route.travelers, 10) || 1);
  const basePrice = Number(getLowestBaseFare());
  if (!Number.isFinite(basePrice) || basePrice <= 0) {
    alert(LIVE_FARES_UNAVAILABLE_TEXT);
    return;
  }

  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    alert("Choose a valid route and departure date before saving preferences.");
    return;
  }

  const pref = FlyvisOtaState.nomadiqPreferences || {};
  const flight = FlyvisOtaState.alertFlightTarget;
  const isProtectedConn = !!document.getElementById("nomadiq-chk-protected-conn")?.checked;
  const eligibility = evaluatePriceLockEligibility(route, FlyvisOtaState.filteredFlights);

  const userId = (typeof FlyvisAuthState !== "undefined" && FlyvisAuthState.currentUser?.uid) || "guest";
  const key = `flyvis_preview_plans_${userId}`;

  const plan = {
    id: `plan_${Date.now()}`,
    previewOnly: true,
    trackingSelection: window.FlyvisFlightChoice?.getTrackingSelection() || null,
    status: eligibility.isEligible ? "Guaranteed Locked Fare Active" : "Direct Booking Plan",
    createdAt: new Date().toISOString(),
    from,
    to,
    date,
    travelers,
    cabinClass: pref.cabin || "economy",
    targetDetermination: "ai_autonomous",
    targetFare: flight ? flight.basePrice : basePrice,
    baseReferenceFare: flight ? flight.basePrice : basePrice,
    desiredMode: "auto_book",
    priceLockEligible: eligibility.isEligible,
    pricingBenchmark: "MakeMyTrip / Standard Retail Parity",
    leadDays: eligibility.leadDays,
    minLeadDays: eligibility.minLeadDays,
    stopLossDate: eligibility.stopLossDateFormatted,
    isMonopoly: eligibility.isMonopoly,
    guaranteePolicy: "100% Flyvo Fare Difference Guarantee (Loss Absorbed by Flyvo if Price Rises)",
    flightMatchRule: flight ? "exact" : (pref.stops === "nonstop" ? "any_nonstop" : "flexible"),
    exactFlight: flight ? `${flight.name} ${flight.flightNumber || flight.flightNum || ""}`.trim() : null,
    baggageKg: Number(pref.baggageKg || 15),
    requireProtectedConnections: isProtectedConn,
    departureTimeWindow: pref.departureSlot || "any",
    stopsPreference: pref.stops || "no_preference",
    preferredAirline: pref.airline || "all",
    selectedAirlines: pref.airline && pref.airline !== "all" ? [pref.airline] : [],
    stops: {
      nonstop: pref.stops === "nonstop" || pref.stops === "no_preference",
      "1stop": pref.stops === "1stop" || pref.stops === "no_preference",
      "2plus": pref.stops === "2plus" || pref.stops === "no_preference"
    }
  };

  try {
    const existing = JSON.parse(localStorage.getItem(key) || "[]");
    const plans = Array.isArray(existing) ? existing : [];
    plans.unshift(plan);
    localStorage.setItem(key, JSON.stringify(plans.slice(0, 30)));
  } catch (error) {
    alert("Could not save flight preferences. Please check local storage.");
    return;
  }

  closePriceAlertModal();
  window.location.href = "/my-flights?plan_saved=1";
}

// Backward-compatibility and global exports
window.submitNomadiqFlightPreferences = submitNomadiqFlightPreferences;
window.submitPriceDropAlert = submitNomadiqFlightPreferences;

let routeHistoryRequestKey = null;
let routeHistoryRequest = null;
let routeHistoryFetchedAt = 0;

function formatObservedInr(amount) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

function routeHistoryForSelectedTrip() {
  const route = FlyvisOtaState.route || {};
  const origin = String(route.origCode || "").toUpperCase();
  const destination = String(route.destCode || "").toUpperCase();
  const departure = String(route.departureDate || "");
  if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination) || !/^\d{4}-\d{2}-\d{2}$/.test(departure)) {
    return Promise.resolve({ days: [] });
  }
  const key = `${origin}-${destination}|${departure}`;
  if (key !== routeHistoryRequestKey || !routeHistoryRequest || Date.now() - routeHistoryFetchedAt > 120000) {
    routeHistoryRequestKey = key;
    routeHistoryFetchedAt = Date.now();
    const query = new URLSearchParams({ from: origin, to: destination, date: departure });
    routeHistoryRequest = fetch(`/api/route-price-history?${query}`)
      .then(response => { if (!response.ok) throw new Error("History unavailable"); return response.json(); })
      .catch(() => ({ days: [], unavailable: true }));
  }
  return routeHistoryRequest;
}

function updateAiAdviceBanner() {
  const currentMetric = document.getElementById("trend-metric-current");
  const base = Number(getLowestBaseFare());
  if (currentMetric) currentMetric.textContent = Number.isFinite(base) && base > 0 ? formatObservedInr(base) : "—";
  const title = document.getElementById("ai-advice-headline");
  const subline = document.getElementById("ai-advice-subline");
  const pill = document.getElementById("ai-rating-pill");
  const rating = document.getElementById("ai-rating-text");

  const eligibility = evaluatePriceLockEligibility(FlyvisOtaState.route, FlyvisOtaState.filteredFlights);

  if (eligibility.isEligible) {
    if (title) title.textContent = `${eligibility.leadDays} Days to Departure · 100% Price Protection Active`;
    if (subline) subline.textContent = `Locked Fare Guarantee: If fares drop, AI books the dip. If fares rise, Flyvo covers the difference. Booked by ${eligibility.stopLossDateFormatted} at the latest.`;
    if (rating) rating.textContent = "100% FARE PROTECTION ACTIVE";
    if (pill) {
      pill.style.background = "#ECFDF5";
      pill.style.borderColor = "#A7F3D0";
      pill.style.color = "#065F46";
      const dot = pill.querySelector("span:first-child");
      if (dot) dot.style.background = "#10B981";
    }
  } else if (eligibility.status === 'SURGE_WINDOW') {
    if (title) title.textContent = `Departs in ${eligibility.leadDays} days — we'll book it right away`;
    if (subline) subline.textContent = `Your flight is soon, so we'll book it right away. Our predictions show fares rarely fall this close to departure.`;
    if (rating) rating.textContent = `BOOKED RIGHT AWAY (${eligibility.leadDays} DAYS OUT)`;
    if (pill) {
      pill.style.background = "#FFFBEB";
      pill.style.borderColor = "#ffe38f";
      pill.style.color = "#92400E";
      const dot = pill.querySelector("span:first-child");
      if (dot) dot.style.background = "#F59E0B";
    }
  } else if (eligibility.status === 'MONOPOLY_ROUTE') {
    if (title) title.textContent = `Single-Carrier Route — Fixed Tariff Schedule`;
    if (subline) subline.textContent = `Operated exclusively by ${eligibility.singleCarrierName || 'one carrier'}. Sectors without airline competition have fixed tariffs; dynamic price drops do not occur.`;
    if (rating) rating.textContent = "FIXED TARIFF ROUTE";
    if (pill) {
      pill.style.background = "#F1F5F9";
      pill.style.borderColor = "#CBD5E1";
      pill.style.color = "#334155";
      const dot = pill.querySelector("span:first-child");
      if (dot) dot.style.background = "#64748B";
    }
  }

  const requestedKey = `${FlyvisOtaState.route.origCode}-${FlyvisOtaState.route.destCode}|${FlyvisOtaState.route.departureDate}`;
  routeHistoryForSelectedTrip().then(history => {
    const activeKey = `${FlyvisOtaState.route.origCode}-${FlyvisOtaState.route.destCode}|${FlyvisOtaState.route.departureDate}`;
    if (activeKey === requestedKey) renderRouteHistory(history);
  });
}

function renderRouteHistory(history) {
  const days = Array.isArray(history?.days) ? history.days.filter(day =>
    /^\d{4}-\d{2}-\d{2}$/.test(day.date) && Number.isFinite(Number(day.lowest_price)) && Number(day.lowest_price) > 0
  ) : [];
  const count = days.length;
  const range = count ? `${days[0].date} → ${days[count - 1].date} · ${count} observed day${count === 1 ? "" : "s"}` : "No observations yet";
  for (const id of ["trend-date-range", "alert-history-range"]) {
    const el = document.getElementById(id);
    if (el) el.textContent = history?.unavailable ? "History unavailable" : range;
  }
  const title = document.getElementById("ai-advice-headline");
  const subline = document.getElementById("ai-advice-subline");
  const pill = document.getElementById("ai-rating-pill");
  const rating = document.getElementById("ai-rating-text");
  const medianMetric = document.getElementById("trend-metric-median");
  const countMetric = document.getElementById("trend-metric-confidence");
  if (countMetric) countMetric.textContent = String(count);
  if (medianMetric) {
    const prices = days.map(day => Number(day.lowest_price)).sort((a, b) => a - b);
    const middle = Math.floor(prices.length / 2);
    medianMetric.textContent = count >= 2 ? formatObservedInr(count % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2) : "—";
  }

  const eligibility = evaluatePriceLockEligibility(FlyvisOtaState.route, FlyvisOtaState.filteredFlights);

  if (eligibility.isEligible) {
    if (title) title.textContent = count ? `${eligibility.leadDays} Days to Departure · Fare Protection Active (${count}d History)` : `${eligibility.leadDays} Days to Departure · 100% Price Protection Active`;
    if (subline) subline.textContent = `Locked Fare Guarantee: If fares drop, AI books the dip. If fares rise, Flyvo covers the difference. Booked by ${eligibility.stopLossDateFormatted} at the latest.`;
    if (rating) rating.textContent = "100% FARE PROTECTION ACTIVE";
    if (pill) {
      pill.style.background = "#ECFDF5";
      pill.style.borderColor = "#A7F3D0";
      pill.style.color = "#065F46";
      const dot = pill.querySelector("span:first-child");
      if (dot) dot.style.background = "#10B981";
    }
  } else if (eligibility.status === 'SURGE_WINDOW') {
    if (title) title.textContent = `Departs in ${eligibility.leadDays} days — we'll book it right away`;
    if (subline) subline.textContent = `Your flight is soon, so we'll book it right away. Our predictions show fares rarely fall this close to departure.`;
    if (rating) rating.textContent = `BOOKED RIGHT AWAY (${eligibility.leadDays} DAYS OUT)`;
    if (pill) {
      pill.style.background = "#FFFBEB";
      pill.style.borderColor = "#ffe38f";
      pill.style.color = "#92400E";
      const dot = pill.querySelector("span:first-child");
      if (dot) dot.style.background = "#F59E0B";
    }
  } else if (eligibility.status === 'MONOPOLY_ROUTE') {
    if (title) title.textContent = `Single-Carrier Route — Fixed Tariff Schedule`;
    if (subline) subline.textContent = `Operated exclusively by ${eligibility.singleCarrierName || 'one carrier'}. Sectors without airline competition have fixed tariffs; dynamic price drops do not occur.`;
    if (rating) rating.textContent = "FIXED TARIFF ROUTE";
    if (pill) {
      pill.style.background = "#F1F5F9";
      pill.style.borderColor = "#CBD5E1";
      pill.style.color = "#334155";
      const dot = pill.querySelector("span:first-child");
      if (dot) dot.style.background = "#64748B";
    }
  }

  drawObservedHistoryChart("ota-historical-trend-canvas", "trend-chart-tooltip", "trend-chart-empty", days);
  drawObservedHistoryChart("alert-history-canvas", "alert-history-tooltip", "alert-history-empty", days);
}

function drawObservedHistoryChart(canvasId, tooltipId, emptyId, days) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const empty = document.getElementById(emptyId);
  if (empty) empty.style.display = days.length ? "none" : "flex";
  const rect = canvas.getBoundingClientRect();
  const width = rect.width || 0;
  const height = rect.height || 0;
  if (!width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);
  if (!days.length) return;

  const prices = days.map(day => Number(day.lowest_price));
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const span = Math.max(1, high - low);
  const minPrice = Math.max(0, low - span * 0.15);
  const maxPrice = high + span * 0.15;
  const left = 48, right = 14, top = 16, bottom = 24;
  const plotWidth = Math.max(1, width - left - right);
  const plotHeight = Math.max(1, height - top - bottom);
  const firstTime = Date.parse(`${days[0].date}T00:00:00Z`);
  const lastTime = Date.parse(`${days[days.length - 1].date}T00:00:00Z`);
  const timeSpan = Math.max(86400000, lastTime - firstTime);
  const x = day => left + (Date.parse(`${day.date}T00:00:00Z`) - firstTime) / timeSpan * plotWidth;
  const y = price => top + (maxPrice - price) / (maxPrice - minPrice) * plotHeight;
  ctx.strokeStyle = "#E2E8F0";
  ctx.fillStyle = "#64748B";
  ctx.font = "10px sans-serif";
  ctx.textAlign = "right";
  for (const price of [low, high]) {
    const yy = y(price);
    ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(width - right, yy); ctx.stroke();
    ctx.fillText(formatObservedInr(price), left - 6, yy + 3);
  }
  ctx.strokeStyle = "#2E7D7E";
  ctx.lineWidth = 2;
  ctx.beginPath();
  days.forEach((day, index) => {
    const xx = x(day), yy = y(Number(day.lowest_price));
    const previous = index ? Date.parse(`${days[index - 1].date}T00:00:00Z`) : 0;
    const current = Date.parse(`${day.date}T00:00:00Z`);
    if (index && current - previous === 86400000) ctx.lineTo(xx, yy);
    else ctx.moveTo(xx, yy);
  });
  if (days.length > 1) ctx.stroke();
  ctx.fillStyle = "#2E7D7E";
  days.forEach(day => { ctx.beginPath(); ctx.arc(x(day), y(Number(day.lowest_price)), 3.5, 0, Math.PI * 2); ctx.fill(); });
  ctx.fillStyle = "#64748B";
  ctx.textAlign = "left";
  ctx.fillText(days[0].date.slice(5), left, height - 5);
  ctx.textAlign = "right";
  ctx.fillText(days[days.length - 1].date.slice(5), width - right, height - 5);
  const tooltip = document.getElementById(tooltipId);
  canvas.onmousemove = event => {
    if (!tooltip) return;
    const bounds = canvas.getBoundingClientRect();
    const mouseX = event.clientX - bounds.left;
    const nearest = days.reduce((best, day) => Math.abs(x(day) - mouseX) < Math.abs(x(best) - mouseX) ? day : best, days[0]);
    tooltip.textContent = `${nearest.date}: ${formatObservedInr(Number(nearest.lowest_price))} · ${nearest.observation_count} search observations`;
    tooltip.style.left = `${x(nearest)}px`;
    tooltip.style.top = `${y(Number(nearest.lowest_price))}px`;
    tooltip.style.display = "block";
  };
  canvas.onmouseleave = () => { if (tooltip) tooltip.style.display = "none"; };
}

function getLowestBaseFare() {
  if (FlyvisOtaState.rawFlights && FlyvisOtaState.rawFlights.length > 0) {
    return Math.min(...FlyvisOtaState.rawFlights.map(f => f.basePrice));
  }
  return null; // no live fares: never substitute a made-up price
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return "Sep 17, 2026";
  const str = String(dateStr).trim();
  let d = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const parts = str.split("-").map(Number);
    d = new Date(parts[0], parts[1] - 1, parts[2]);
  } else {
    d = new Date(dateStr);
  }
  if (!d || isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-GB", { month: "short", day: "numeric", year: "numeric" });
}

function getDatePricingMultiplier(dateStr) {
  if (!dateStr) return 1.0;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return 1.0;

  const dayOfWeek = d.getDay(); // 0: Sun, 1: Mon, 2: Tue, 3: Wed, 4: Thu, 5: Fri, 6: Sat
  let dayFactor = 1.0;
  if (dayOfWeek === 5) dayFactor = 1.15; // Friday weekend surge (+15%)
  else if (dayOfWeek === 0) dayFactor = 1.18; // Sunday peak (+18%)
  else if (dayOfWeek === 6) dayFactor = 1.10; // Saturday (+10%)
  else if (dayOfWeek === 4) dayFactor = 1.06; // Thursday (+6%)
  else if (dayOfWeek === 1) dayFactor = 1.02; // Monday (+2%)
  else if (dayOfWeek === 2) dayFactor = 0.92; // Tuesday (-8%)
  else if (dayOfWeek === 3) dayFactor = 0.94; // Wednesday (-6%)

  // Date variance (+/- 4%) so every calendar date has unique live market quotes
  const dayNum = d.getDate();
  const monthNum = d.getMonth() + 1;
  const hashMod = ((dayNum * 7 + monthNum * 13) % 9) - 4; // -4% to +4%
  const hashFactor = 1 + (hashMod / 100);

  return dayFactor * hashFactor;
}

// Shown whenever live fares can't be loaded. Customers must never see invented flights or prices:
// a fare they lock is a promise Flyvo pays for (2026-11-03).
const LIVE_FARES_UNAVAILABLE_TEXT = "Live fares aren't available right now. Please try again in a few minutes.";
function markLiveFaresUnavailable(orig, dest, date) {
  FlyvisOtaState.liveFaresUnavailable = { orig, dest, date, at: Date.now() };
  const counterEl = document.getElementById("ota-results-counter");
  if (counterEl) counterEl.textContent = LIVE_FARES_UNAVAILABLE_TEXT;
  return [];
}
window.markLiveFaresUnavailable = markLiveFaresUnavailable;

// RETIRED 2026-11-03: this produced made-up flights and prices that customers could lock.
// Kept only for reference; it always returns no flights. Do not re-enable.
function generateCalibratedFallbackFlights(orig, dest, date) {
  return [];
  const pairKey = `${orig}-${dest}`;
  const reverseKey = `${dest}-${orig}`;

  // Route Profiles: [ Carrier, FlightNum, DepartureTime, Duration, Stops, BasePrice ]
  const SPECIFIC_ROUTES = {
    // 1. Kerala <-> UAE / Gulf (High frequency, high diaspora volume)
    "CNN-DXB": [
      { name: "Air India Express", flightNum: "IX 745", departureTime: "08:15 AM – 10:45 AM", duration: "4 hr 00 min", stops: "Nonstop", basePrice: 8900 },
      { name: "IndiGo", flightNum: "6E 1435", departureTime: "11:45 AM – 02:25 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 9600 },
      { name: "Air Arabia", flightNum: "G9 462", departureTime: "09:30 PM – 12:05 AM", duration: "4 hr 05 min", stops: "Nonstop", basePrice: 9800 }
    ],
    "CNN-DOH": [
      { name: "Air India Express", flightNum: "IX 773", departureTime: "09:00 AM – 11:15 AM", duration: "4 hr 45 min", stops: "Nonstop", basePrice: 9200 },
      { name: "IndiGo", flightNum: "6E 1743", departureTime: "07:30 PM – 09:50 PM", duration: "4 hr 50 min", stops: "Nonstop", basePrice: 9900 }
    ],
    "CNN-SHJ": [
      { name: "Air India Express", flightNum: "IX 743", departureTime: "07:15 AM – 09:45 AM", duration: "4 hr 00 min", stops: "Nonstop", basePrice: 8700 },
      { name: "Air Arabia", flightNum: "G9 460", departureTime: "06:10 PM – 08:40 PM", duration: "4 hr 00 min", stops: "Nonstop", basePrice: 9200 }
    ],
    "CNN-AUH": [
      { name: "Air India Express", flightNum: "IX 715", departureTime: "08:45 AM – 11:25 AM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 9400 },
      { name: "IndiGo", flightNum: "6E 1431", departureTime: "02:15 PM – 04:55 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 9900 }
    ],
    "CNN-DEL": [
      { name: "IndiGo", flightNum: "6E 2144", departureTime: "06:30 AM – 09:40 AM", duration: "3 hr 10 min", stops: "Nonstop", basePrice: 6800 },
      { name: "Air India", flightNum: "AI 582", departureTime: "04:15 PM – 07:35 PM", duration: "3 hr 20 min", stops: "Nonstop", basePrice: 7400 }
    ],
    "CNN-BOM": [
      { name: "IndiGo", flightNum: "6E 5321", departureTime: "07:00 AM – 08:50 AM", duration: "1 hr 50 min", stops: "Nonstop", basePrice: 3800 },
      { name: "Air India", flightNum: "AI 642", departureTime: "05:15 PM – 07:10 PM", duration: "1 hr 55 min", stops: "Nonstop", basePrice: 4400 }
    ],
    "CNN-BLR": [
      { name: "IndiGo", flightNum: "6E 7122", departureTime: "08:30 AM – 09:35 AM", duration: "1 hr 05 min", stops: "Nonstop", basePrice: 2600 }
    ],
    "COK-DXB": [
      { name: "Air India Express", flightNum: "IX 437", departureTime: "01:20 AM – 04:00 AM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 9100 },
      { name: "Air India Express", flightNum: "IX 435", departureTime: "07:15 AM – 09:55 AM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 9400 },
      { name: "IndiGo", flightNum: "6E 1488", departureTime: "11:30 AM – 02:10 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 10200 },
      { name: "flydubai", flightNum: "FZ 444", departureTime: "04:20 PM – 07:05 PM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 11800 },
      { name: "Emirates", flightNum: "EK 533", departureTime: "09:30 PM – 12:15 AM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 16200 }
    ],
    "CCJ-DXB": [
      { name: "Air India Express", flightNum: "IX 345", departureTime: "08:45 AM – 11:20 AM", duration: "4 hr 05 min", stops: "Nonstop", basePrice: 9100 },
      { name: "IndiGo", flightNum: "6E 1421", departureTime: "01:15 PM – 03:50 PM", duration: "4 hr 05 min", stops: "Nonstop", basePrice: 9800 },
      { name: "flydubai", flightNum: "FZ 454", departureTime: "06:10 PM – 08:50 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 11400 },
      { name: "Air Arabia", flightNum: "G9 452", departureTime: "10:45 PM – 01:20 AM", duration: "4 hr 05 min", stops: "Nonstop", basePrice: 10600 }
    ],
    "TRV-DXB": [
      { name: "Air India Express", flightNum: "IX 539", departureTime: "06:30 AM – 09:15 AM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 9600 },
      { name: "IndiGo", flightNum: "6E 1407", departureTime: "12:10 PM – 03:00 PM", duration: "4 hr 20 min", stops: "Nonstop", basePrice: 10400 },
      { name: "Emirates", flightNum: "EK 523", departureTime: "04:30 AM – 07:15 AM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 16800 }
    ],

    // 2. Mumbai <-> UAE / Gulf
    "BOM-DXB": [
      { name: "Air India Express", flightNum: "IX 251", departureTime: "00:45 AM – 02:45 AM", duration: "3 hr 30 min", stops: "Nonstop", basePrice: 10100 },
      { name: "Air India Express", flightNum: "IX 247", departureTime: "06:45 AM – 08:45 AM", duration: "3 hr 30 min", stops: "Nonstop", basePrice: 10500 },
      { name: "IndiGo", flightNum: "6E 61", departureTime: "10:15 AM – 12:15 PM", duration: "3 hr 30 min", stops: "Nonstop", basePrice: 11200 },
      { name: "flydubai", flightNum: "FZ 446", departureTime: "02:30 PM – 04:35 PM", duration: "3 hr 35 min", stops: "Nonstop", basePrice: 12800 },
      { name: "Emirates", flightNum: "EK 501", departureTime: "04:30 AM – 06:30 AM", duration: "3 hr 30 min", stops: "Nonstop", basePrice: 17400 }
    ],

    // 3. Delhi <-> UAE / Gulf
    "DEL-DXB": [
      { name: "IndiGo + flydubai", flightNum: "6E 2104 / FZ 446", departureTime: "06:15 AM – 04:35 PM", duration: "10 hr 20 min", stops: "1 Stop (BOM)", layoverAirport: "BOM", layoverMinutes: 85, layoverDuration: "1 hr 25 min", isSelfTransfer: true, isInterTerminal: true, basePrice: 9400 },
      { name: "Akasa Air + Air Arabia", flightNum: "QP 1120 / G9 460", departureTime: "10:30 AM – 08:40 PM", duration: "10 hr 10 min", stops: "1 Stop (BOM)", layoverAirport: "BOM", layoverMinutes: 240, layoverDuration: "4 hr 00 min", isSelfTransfer: true, isInterTerminal: true, basePrice: 9900 },
      { name: "Air India", flightNum: "AI 915", departureTime: "01:30 AM – 04:00 AM", duration: "4 hr 00 min", stops: "Nonstop", basePrice: 11900 },
      { name: "Air India Express", flightNum: "IX 141", departureTime: "08:30 AM – 10:55 AM", duration: "3 hr 55 min", stops: "Nonstop", basePrice: 12800 },
      { name: "IndiGo", flightNum: "6E 1475", departureTime: "10:15 AM – 12:40 PM", duration: "3 hr 55 min", stops: "Nonstop", basePrice: 13400 },
      { name: "flydubai", flightNum: "FZ 442", departureTime: "03:40 PM – 06:10 PM", duration: "4 hr 00 min", stops: "Nonstop", basePrice: 14900 },
      { name: "Emirates", flightNum: "EK 513", departureTime: "04:10 AM – 06:35 AM", duration: "3 hr 55 min", stops: "Nonstop", basePrice: 19800 }
    ],

    // 4. Bangalore / Hyderabad / Chennai <-> Gulf
    "BLR-DXB": [
      { name: "IndiGo", flightNum: "6E 1485", departureTime: "07:20 AM – 10:00 AM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 11900 },
      { name: "Air India", flightNum: "AI 995", departureTime: "01:30 PM – 04:10 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 13200 },
      { name: "Emirates", flightNum: "EK 565", departureTime: "10:30 AM – 01:10 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 18200 }
    ],
    "HYD-DXB": [
      { name: "IndiGo", flightNum: "6E 1465", departureTime: "08:15 AM – 10:50 AM", duration: "4 hr 05 min", stops: "Nonstop", basePrice: 11600 },
      { name: "Air India", flightNum: "AI 951", departureTime: "12:45 PM – 03:20 PM", duration: "4 hr 05 min", stops: "Nonstop", basePrice: 12400 },
      { name: "Emirates", flightNum: "EK 527", departureTime: "09:50 PM – 12:25 AM", duration: "4 hr 05 min", stops: "Nonstop", basePrice: 17900 }
    ],
    "MAA-DXB": [
      { name: "IndiGo", flightNum: "6E 1471", departureTime: "06:50 AM – 09:40 AM", duration: "4 hr 20 min", stops: "Nonstop", basePrice: 11400 },
      { name: "Air India", flightNum: "AI 907", departureTime: "11:25 AM – 02:15 PM", duration: "4 hr 20 min", stops: "Nonstop", basePrice: 12200 },
      { name: "Emirates", flightNum: "EK 543", departureTime: "03:45 AM – 06:35 AM", duration: "4 hr 20 min", stops: "Nonstop", basePrice: 17600 }
    ],

    // 5. Southeast Asia Corridors
    "MAA-SIN": [
      { name: "Air India Express", flightNum: "IX 682", departureTime: "06:15 AM – 12:55 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 10400 },
      { name: "IndiGo", flightNum: "6E 1007", departureTime: "10:45 AM – 05:30 PM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 11200 },
      { name: "Singapore Airlines", flightNum: "SQ 529", departureTime: "11:15 PM – 06:00 AM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 19500 }
    ],
    "BOM-SIN": [
      { name: "IndiGo", flightNum: "6E 1019", departureTime: "07:30 AM – 03:45 PM", duration: "5 hr 45 min", stops: "Nonstop", basePrice: 15400 },
      { name: "Air India", flightNum: "AI 342", departureTime: "11:55 PM – 07:55 AM", duration: "5 hr 30 min", stops: "Nonstop", basePrice: 17800 },
      { name: "Singapore Airlines", flightNum: "SQ 421", departureTime: "11:45 AM – 07:50 PM", duration: "5 hr 35 min", stops: "Nonstop", basePrice: 23500 }
    ],
    "DEL-SIN": [
      { name: "IndiGo", flightNum: "6E 1005", departureTime: "08:25 AM – 04:40 PM", duration: "5 hr 45 min", stops: "Nonstop", basePrice: 16900 },
      { name: "Air India", flightNum: "AI 382", departureTime: "11:00 PM – 07:15 AM", duration: "5 hr 45 min", stops: "Nonstop", basePrice: 19800 },
      { name: "Singapore Airlines", flightNum: "SQ 401", departureTime: "09:50 AM – 06:10 PM", duration: "5 hr 50 min", stops: "Nonstop", basePrice: 25800 }
    ],
    "DEL-BKK": [
      { name: "IndiGo", flightNum: "6E 1051", departureTime: "05:30 AM – 11:15 AM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 13800 },
      { name: "SpiceJet", flightNum: "SG 87", departureTime: "10:15 AM – 04:05 PM", duration: "4 hr 20 min", stops: "Nonstop", basePrice: 12900 },
      { name: "THAI", flightNum: "TG 324", departureTime: "11:55 AM – 05:35 PM", duration: "4 hr 10 min", stops: "Nonstop", basePrice: 19400 }
    ],

    // 6. Domestic India Routes (Short vs Trunk vs Long)
    "BOM-GOI": [
      { name: "IndiGo", flightNum: "6E 341", departureTime: "07:30 AM – 08:40 AM", duration: "1 hr 10 min", stops: "Nonstop", basePrice: 3200 },
      { name: "Akasa Air", flightNum: "QP 1420", departureTime: "11:15 AM – 12:25 PM", duration: "1 hr 10 min", stops: "Nonstop", basePrice: 3050 },
      { name: "SpiceJet", flightNum: "SG 108", departureTime: "04:45 PM – 05:55 PM", duration: "1 hr 10 min", stops: "Nonstop", basePrice: 2900 },
      { name: "Air India", flightNum: "AI 631", departureTime: "08:15 PM – 09:30 PM", duration: "1 hr 15 min", stops: "Nonstop", basePrice: 3800 }
    ],
    "BOM-GOX": [
      { name: "IndiGo", flightNum: "6E 621", departureTime: "08:00 AM – 09:10 AM", duration: "1 hr 10 min", stops: "Nonstop", basePrice: 3150 },
      { name: "Akasa Air", flightNum: "QP 1350", departureTime: "01:30 PM – 02:40 PM", duration: "1 hr 10 min", stops: "Nonstop", basePrice: 3000 }
    ],
    "BLR-MAA": [
      { name: "IndiGo", flightNum: "6E 428", departureTime: "06:30 AM – 07:25 AM", duration: "0 hr 55 min", stops: "Nonstop", basePrice: 2750 },
      { name: "Akasa Air", flightNum: "QP 1184", departureTime: "10:15 AM – 11:10 AM", duration: "0 hr 55 min", stops: "Nonstop", basePrice: 2600 },
      { name: "Air India", flightNum: "AI 562", departureTime: "07:45 PM – 08:45 PM", duration: "1 hr 00 min", stops: "Nonstop", basePrice: 3200 }
    ],
    "DEL-IXC": [
      { name: "IndiGo", flightNum: "6E 2191", departureTime: "06:15 AM – 07:15 AM", duration: "1 hr 00 min", stops: "Nonstop", basePrice: 2850 },
      { name: "Air India", flightNum: "AI 463", departureTime: "04:30 PM – 05:35 PM", duration: "1 hr 05 min", stops: "Nonstop", basePrice: 3400 }
    ],
    "DEL-JAI": [
      { name: "IndiGo", flightNum: "6E 7215", departureTime: "07:00 AM – 07:55 AM", duration: "0 hr 55 min", stops: "Nonstop", basePrice: 2700 },
      { name: "Air India", flightNum: "AI 491", departureTime: "05:15 PM – 06:15 PM", duration: "1 hr 00 min", stops: "Nonstop", basePrice: 3100 }
    ],
    "DEL-BOM": [
      { name: "IndiGo", flightNum: "6E 2104", departureTime: "06:15 AM – 08:30 AM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 5400 },
      { name: "Akasa Air", flightNum: "QP 1120", departureTime: "03:15 PM – 05:30 PM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 5150 },
      { name: "SpiceJet", flightNum: "SG 8142", departureTime: "07:45 PM – 10:00 PM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 4950 },
      { name: "Air India", flightNum: "AI 887", departureTime: "10:30 AM – 12:45 PM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 6250 }
    ],
    "BLR-BOM": [
      { name: "IndiGo", flightNum: "6E 5312", departureTime: "06:00 AM – 07:40 AM", duration: "1 hr 40 min", stops: "Nonstop", basePrice: 4200 },
      { name: "Akasa Air", flightNum: "QP 1102", departureTime: "11:45 AM – 01:25 PM", duration: "1 hr 40 min", stops: "Nonstop", basePrice: 3950 },
      { name: "Air India", flightNum: "AI 610", departureTime: "08:15 PM – 10:00 PM", duration: "1 hr 45 min", stops: "Nonstop", basePrice: 4850 }
    ],
    "DEL-BLR": [
      { name: "IndiGo", flightNum: "6E 2033", departureTime: "06:45 AM – 09:30 AM", duration: "2 hr 45 min", stops: "Nonstop", basePrice: 6800 },
      { name: "Akasa Air", flightNum: "QP 1332", departureTime: "02:15 PM – 05:00 PM", duration: "2 hr 45 min", stops: "Nonstop", basePrice: 6400 },
      { name: "Air India", flightNum: "AI 803", departureTime: "06:10 AM – 08:55 AM", duration: "2 hr 45 min", stops: "Nonstop", basePrice: 7600 }
    ],
    "DEL-CCU": [
      { name: "IndiGo", flightNum: "6E 205", departureTime: "06:00 AM – 08:10 AM", duration: "2 hr 10 min", stops: "Nonstop", basePrice: 5800 },
      { name: "SpiceJet", flightNum: "SG 263", departureTime: "03:45 PM – 05:55 PM", duration: "2 hr 10 min", stops: "Nonstop", basePrice: 5300 },
      { name: "Air India", flightNum: "AI 701", departureTime: "07:30 PM – 09:40 PM", duration: "2 hr 10 min", stops: "Nonstop", basePrice: 6600 }
    ],
    "DEL-COK": [
      { name: "IndiGo", flightNum: "6E 2408", departureTime: "06:00 AM – 09:15 AM", duration: "3 hr 15 min", stops: "Nonstop", basePrice: 8400 },
      { name: "Akasa Air", flightNum: "QP 1822", departureTime: "10:30 AM – 01:50 PM", duration: "3 hr 20 min", stops: "Nonstop", basePrice: 7900 },
      { name: "Air India", flightNum: "AI 512", departureTime: "07:45 PM – 11:00 PM", duration: "3 hr 15 min", stops: "Nonstop", basePrice: 9400 }
    ],
    "DEL-TRV": [
      { name: "IndiGo", flightNum: "6E 2119", departureTime: "05:45 AM – 09:10 AM", duration: "3 hr 25 min", stops: "Nonstop", basePrice: 8900 },
      { name: "Air India", flightNum: "AI 425", departureTime: "06:30 PM – 09:55 PM", duration: "3 hr 25 min", stops: "Nonstop", basePrice: 9800 }
    ],

    // 7. India <-> London / Europe
    "DEL-LHR": [
      { name: "Air India", flightNum: "AI 161", departureTime: "02:45 AM – 07:30 AM", duration: "9 hr 15 min", stops: "Nonstop", basePrice: 48500 },
      { name: "Virgin Atlantic", flightNum: "VS 301", departureTime: "08:45 AM – 01:50 PM", duration: "9 hr 35 min", stops: "Nonstop", basePrice: 52500 },
      { name: "British Airways", flightNum: "BA 142", departureTime: "03:15 AM – 08:10 AM", duration: "9 hr 25 min", stops: "Nonstop", basePrice: 54000 },
      { name: "Qatar Airways", flightNum: "QR 571", departureTime: "09:55 AM – 06:45 PM", duration: "13 hr 20 min", stops: "1 Stop (DOH)", basePrice: 41200 }
    ],
    "BOM-LHR": [
      { name: "Air India", flightNum: "AI 129", departureTime: "06:15 AM – 11:30 AM", duration: "9 hr 45 min", stops: "Nonstop", basePrice: 49200 },
      { name: "Virgin Atlantic", flightNum: "VS 355", departureTime: "02:15 AM – 07:30 AM", duration: "9 hr 45 min", stops: "Nonstop", basePrice: 53200 },
      { name: "British Airways", flightNum: "BA 198", departureTime: "01:15 PM – 06:30 PM", duration: "9 hr 45 min", stops: "Nonstop", basePrice: 54800 }
    ],

    // 8. India <-> North America (US / Canada)
    "DEL-JFK": [
      { name: "Air India", flightNum: "AI 101", departureTime: "02:15 AM – 07:30 AM", duration: "15 hr 45 min", stops: "Nonstop", basePrice: 86500 },
      { name: "Qatar Airways", flightNum: "QR 701", departureTime: "03:45 AM – 03:15 PM", duration: "18 hr 15 min", stops: "1 Stop (DOH)", basePrice: 71500 },
      { name: "Emirates", flightNum: "EK 201", departureTime: "04:30 AM – 04:20 PM", duration: "18 hr 40 min", stops: "1 Stop (DXB)", basePrice: 74800 },
      { name: "British Airways", flightNum: "BA 143", departureTime: "07:15 AM – 06:40 PM", duration: "19 hr 10 min", stops: "1 Stop (LHR)", basePrice: 78200 }
    ],
    "BOM-SFO": [
      { name: "Air India", flightNum: "AI 179", departureTime: "02:30 PM – 06:00 PM", duration: "16 hr 00 min", stops: "Nonstop", basePrice: 89500 },
      { name: "Singapore Airlines", flightNum: "SQ 421", departureTime: "11:45 AM – 08:30 PM", duration: "21 hr 15 min", stops: "1 Stop (SIN)", basePrice: 76400 },
      { name: "Emirates", flightNum: "EK 501", departureTime: "04:30 AM – 02:15 PM", duration: "21 hr 15 min", stops: "1 Stop (DXB)", basePrice: 78900 }
    ],

    // 9. India <-> Australia
    "DEL-SYD": [
      { name: "Air India", flightNum: "AI 302", departureTime: "01:45 PM – 07:10 AM", duration: "12 hr 25 min", stops: "Nonstop", basePrice: 58500 },
      { name: "Malaysia Airlines", flightNum: "MH 191", departureTime: "06:10 AM – 08:30 PM", duration: "16 hr 20 min", stops: "1 Stop (KUL)", basePrice: 46800 },
      { name: "Singapore Airlines", flightNum: "SQ 401", departureTime: "09:30 AM – 06:15 AM", duration: "15 hr 45 min", stops: "1 Stop (SIN)", basePrice: 52400 },
      { name: "Qantas", flightNum: "QF 68", departureTime: "10:15 AM – 05:40 AM", duration: "15 hr 30 min", stops: "1 Stop (SIN)", basePrice: 64200 }
    ]
  };

  let flights = SPECIFIC_ROUTES[pairKey] || SPECIFIC_ROUTES[reverseKey];

  if (!flights) {
    const indiaHubs = ["DEL","BOM","BLR","HYD","MAA","CCU","COK","AMD","GOI","GOX","PNQ","VGA","TRV","CCJ","CNN","IXE","CJB","TRZ","IXM","TCR","SXV","VTZ","TIR","RJA","CDP","KJB","MYQ","IXG","HBX","GBI","RQY","LKO","VNS","AYJ","KNU","GOP","BEK","AGR","HDX","JAI","UDR","JDH","JSA","BKB","KQH","IXC","ATQ","SXR","IXJ","IXL","DED","PGH","KUU","DHM","SLV","PAT","GAY","DBR","DGH","IXR","BBI","JRG","RRK","RDP","IXB","GAU","DIB","IXS","JRH","IXA","IMF","DMU","SHL","AJL","PYG","HGI","IXT","TEI","RUP","NAG","IDR","BHO","GWL","JLR","HJR","RPR","STV","BDQ","HSR","BHU","JGA","IXY","IXK","PBD","DIU","BHJ","SAG","ISK","IXU","KLH","SDV","NDC","JLG","IXZ","AGX"];
    const middleEastHubs = ["DXB","AUH","SHJ","DOH","BAH","KWI","MCT","RUH","JED"];
    const europeHubs = ["LHR","LGW","CDG","FRA","AMS","FCO","ZRH","MAD","BCN"];
    const southeastAsiaHubs = ["SIN","BKK","DMK","HKT","KUL","DPS","HAN","SGN"];
    const eastAsiaHubs = ["NRT","HND","ICN","HKG","TPE","PVG"];
    const oceaniaHubs = ["SYD","MEL","AKL","BNE","PER"];
    const americasHubs = ["JFK","SFO","ORD","YYZ","YVR","LAX","EWR","BOS","IAD","SEA"];

    const origIsIndia = indiaHubs.includes(orig);
    const destIsIndia = indiaHubs.includes(dest);
    const origIsME = middleEastHubs.includes(orig);
    const destIsME = middleEastHubs.includes(dest);
    const origIsOceania = oceaniaHubs.includes(orig);
    const destIsOceania = oceaniaHubs.includes(dest);
    const origIsEurope = europeHubs.includes(orig);
    const destIsEurope = europeHubs.includes(dest);
    const origIsAmericas = americasHubs.includes(orig);
    const destIsAmericas = americasHubs.includes(dest);
    const origIsSEA = southeastAsiaHubs.includes(orig);
    const destIsSEA = southeastAsiaHubs.includes(dest);
    const origIsEA = eastAsiaHubs.includes(orig);
    const destIsEA = eastAsiaHubs.includes(dest);

    // Fallback based on corridor category
    if (origIsIndia && destIsIndia) {
      flights = [
        { name: "IndiGo", flightNum: "6E 2104", departureTime: "06:15 AM – 08:30 AM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 5400 },
        { name: "Akasa Air", flightNum: "QP 1120", departureTime: "03:15 PM – 05:30 PM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 5150 },
        { name: "SpiceJet", flightNum: "SG 8142", departureTime: "07:45 PM – 10:00 PM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 4950 },
        { name: "Air India", flightNum: "AI 887", departureTime: "10:30 AM – 12:45 PM", duration: "2 hr 15 min", stops: "Nonstop", basePrice: 6250 }
      ];
    } else if ((origIsIndia && destIsME) || (origIsME && destIsIndia)) {
      flights = [
        { name: "Air India Express", flightNum: "IX 435", departureTime: "08:30 AM – 11:15 AM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 11800 },
        { name: "IndiGo", flightNum: "6E 1475", departureTime: "10:15 AM – 01:10 PM", duration: "4 hr 25 min", stops: "Nonstop", basePrice: 12400 },
        { name: "flydubai", flightNum: "FZ 442", departureTime: "03:40 PM – 06:25 PM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 13900 },
        { name: "Emirates", flightNum: "EK 531", departureTime: "04:30 AM – 07:15 AM", duration: "4 hr 15 min", stops: "Nonstop", basePrice: 18500 }
      ];
    } else if ((origIsIndia && destIsAmericas) || (origIsAmericas && destIsIndia)) {
      flights = [
        { name: "Qatar Airways", flightNum: "QR 701", departureTime: "03:45 AM – 03:15 PM", duration: "18 hr 15 min", stops: "1 Stop (DOH)", basePrice: 71500 },
        { name: "Emirates", flightNum: "EK 201", departureTime: "04:30 AM – 04:20 PM", duration: "18 hr 40 min", stops: "1 Stop (DXB)", basePrice: 74800 },
        { name: "British Airways", flightNum: "BA 143", departureTime: "07:15 AM – 06:40 PM", duration: "19 hr 10 min", stops: "1 Stop (LHR)", basePrice: 78200 },
        { name: "Air India", flightNum: "AI 101", departureTime: "02:15 AM – 07:30 AM", duration: "15 hr 45 min", stops: "Nonstop", basePrice: 86500 }
      ];
    } else if ((origIsIndia && destIsEurope) || (origIsEurope && destIsIndia)) {
      flights = [
        { name: "Qatar Airways", flightNum: "QR 571", departureTime: "09:55 AM – 06:45 PM", duration: "13 hr 20 min", stops: "1 Stop (DOH)", basePrice: 41200 },
        { name: "Air India", flightNum: "AI 161", departureTime: "02:45 AM – 07:30 AM", duration: "9 hr 15 min", stops: "Nonstop", basePrice: 48500 },
        { name: "Virgin Atlantic", flightNum: "VS 301", departureTime: "08:45 AM – 01:50 PM", duration: "9 hr 35 min", stops: "Nonstop", basePrice: 52500 },
        { name: "British Airways", flightNum: "BA 142", departureTime: "03:15 AM – 08:10 AM", duration: "9 hr 25 min", stops: "Nonstop", basePrice: 54000 }
      ];
    } else if ((origIsOceania && destIsME) || (origIsME && destIsOceania)) {
      flights = [
        { name: "Singapore Airlines", flightNum: "SQ 232", departureTime: "11:15 AM – 09:10 PM", duration: "17 hr 55 min", stops: "1 Stop (SIN)", basePrice: 69800 },
        { name: "Qatar Airways", flightNum: "QR 909", departureTime: "09:30 PM – 05:45 AM", duration: "18 hr 15 min", stops: "1 Stop (DOH)", basePrice: 72400 },
        { name: "Emirates", flightNum: "EK 415", departureTime: "06:00 AM – 02:20 PM", duration: "14 hr 20 min", stops: "Nonstop", basePrice: 78500 }
      ];
    } else if ((origIsAmericas && destIsEurope) || (origIsEurope && destIsAmericas)) {
      flights = [
        { name: "Virgin Atlantic", flightNum: "VS 4", departureTime: "06:30 PM – 06:30 AM", duration: "7 hr 00 min", stops: "Nonstop", basePrice: 44800 },
        { name: "British Airways", flightNum: "BA 178", departureTime: "08:00 AM – 07:45 PM", duration: "6 hr 45 min", stops: "Nonstop", basePrice: 46500 },
        { name: "Air France", flightNum: "AF 7", departureTime: "07:30 PM – 08:45 AM", duration: "7 hr 15 min", stops: "Nonstop", basePrice: 48200 }
      ];
    } else {
      flights = [
        { name: "Qatar Airways", flightNum: "QR 405", departureTime: "11:20 AM – 10:45 PM", duration: "15 hr 25 min", stops: "1 Stop (DOH)", basePrice: 54200 },
        { name: "Singapore Airlines", flightNum: "SQ 512", departureTime: "03:45 PM – 04:30 AM", duration: "16 hr 45 min", stops: "1 Stop (SIN)", basePrice: 56800 },
        { name: "Emirates", flightNum: "EK 301", departureTime: "07:30 AM – 06:15 PM", duration: "14 hr 45 min", stops: "1 Stop (DXB)", basePrice: 58500 },
        { name: "British Airways", flightNum: "BA 208", departureTime: "08:15 PM – 09:30 AM", duration: "17 hr 15 min", stops: "1 Stop (LHR)", basePrice: 61500 }
      ];
    }
  }

  // Apply date multiplier & day-to-day dynamic variance
  const multiplier = getDatePricingMultiplier(date);
  const dateObj = new Date(date || "2026-09-17");
  const dayNum = isNaN(dateObj.getTime()) ? 17 : dateObj.getDate();

  return flights.map((f, idx) => {
    const fltVar = 1.0 + (((idx * 7 + dayNum) % 7) - 3) * 0.015;
    const finalPrice = Math.max(2500, Math.round((f.basePrice * multiplier * fltVar) / 50) * 50);

    let fNum = f.flightNum;
    if (fNum) {
      const parts = fNum.split(" ");
      if (parts.length === 2 && !isNaN(parts[1])) {
        fNum = `${parts[0]} ${parseInt(parts[1]) + (dayNum % 5)}`;
      }
    }

    return {
      ...f,
      previewOnly: true,
      flightNum: fNum,
      basePrice: finalPrice
    };
  });
}

/**
 * ============================================================================
 * 5-STEP SMART FLIGHT BOOKING FUNNEL CONTROLLER
 * Zero raw flight matrix listings • 100% price lock guarantee • Verified passport KYC
 * ============================================================================
 */

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// The signed-in user, from our auth state or straight from Firebase (covers the moment before our listener runs).
function flyvoSignedInUser() {
  try {
    return (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.currentUser)
      || (window.firebase && firebase.auth && firebase.auth().currentUser) || null;
  } catch (e) { return null; }
}
function flyvoAskSignIn(then) {
  const done = () => { if (flyvoSignedInUser()) then(); };
  if (typeof openAuthGateModal === 'function') openAuthGateModal('book this flight. Your booking is saved to your account, so you can see it on any device', done);
  else alert('Please log in to book this flight.');
}

function goToFunnelStep(stepNum) {
  const isConfirmed = (stepNum === 'confirmed' || stepNum === 6);
  const targetStep = isConfirmed ? 6 : Math.max(1, Math.min(5, parseInt(stepNum, 10) || 1));

  // Navigation validations
  if (targetStep === 2) {
    if (!FlyvisOtaState.route.origCode || !FlyvisOtaState.route.destCode) {
      alert("Please select both origin and destination airports before proceeding.");
      return;
    }
    // Flight options replace the former preference checkpoint.
    FlyvisOtaState.searchView = 'flights';
  } else if (targetStep === 3) {
    if (!FlyvisOtaState.selectedFlightForBooking) {
      if (window.FlyvisFlightChoice && FlyvisOtaState.searchView === 'flights') { window.FlyvisFlightChoice.showFlightResults(); return; }
      if (window.FlyvisFlightChoice && FlyvisOtaState.searchView === 'choice') { window.FlyvisFlightChoice.showSearchChoice(); return; }
      handleStep2ScanFlights();
      return;
    }
  } else if (targetStep === 4) {
    if (!FlyvisOtaState.selectedFlightForBooking) {
      goToFunnelStep(2);
      return;
    }
    // 21 Nov 2026: sign-in is required before traveller details and payment, so every booking belongs to an
    // account (saved in Firebase, visible in Admin, and on any device), never only in one browser.
    if (!flyvoSignedInUser()) { flyvoAskSignIn(() => goToFunnelStep(4)); return; }
  } else if (targetStep === 5) {
    if (!flyvoSignedInUser()) { flyvoAskSignIn(() => goToFunnelStep(5)); return; }
    if (!validateTravelerDetailsForFunnel()) {
      return;
    }
  }

  // Toggle pane visibility
  for (let i = 1; i <= 5; i++) {
    const pane = document.getElementById(`smart-pane-${i}`);
    if (pane) {
      pane.style.display = (!isConfirmed && i === targetStep) ? "block" : "none";
    }
  }
  const confPane = document.getElementById("smart-pane-confirmed");
  if (confPane) {
    confPane.style.display = isConfirmed ? "block" : "none";
  }

  const previousFunnelStep = FlyvisOtaState.currentFunnelStep ?? 1;
  FlyvisOtaState.currentFunnelStep = targetStep;
  window.dispatchEvent(new CustomEvent('flyvis:funnel-step-change', {
    detail: { from: previousFunnelStep, to: targetStep }
  }));

  // Toggle Header Funnel Mode (Back Button on Left + Direct Stepper in Center)
  const navFunnelLeft = document.getElementById("nav-funnel-left");
  const navLogoWrapper = document.getElementById("nav-logo-wrapper");
  const navPillCenter = document.getElementById("nav-pill-center");
  const navbar = document.getElementById("navbar");
  const hStep1Sub = document.getElementById("header-step1-sub");

  if (targetStep === 1 || isConfirmed) {
    if (navFunnelLeft) navFunnelLeft.style.display = "none";
    if (navLogoWrapper) navLogoWrapper.style.display = "flex";
    if (navPillCenter) navPillCenter.style.display = "block";
    if (navbar) navbar.classList.remove("funnel-header-active");
  } else {
    if (navFunnelLeft) navFunnelLeft.style.display = "flex";
    if (navLogoWrapper) navLogoWrapper.style.display = "none";
    if (navPillCenter) navPillCenter.style.display = "none";
    if (navbar) navbar.classList.add("funnel-header-active");
    if (hStep1Sub && FlyvisOtaState.route?.origCode && FlyvisOtaState.route?.destCode) {
      hStep1Sub.textContent = `${FlyvisOtaState.route.origCode} → ${FlyvisOtaState.route.destCode}`;
    }
  }

  // Update Progress Bar (Direct Header Stepper)
  const stepsBar = document.getElementById("smart-funnel-steps-bar");
  if (stepsBar) {
    stepsBar.style.display = (targetStep === 1 || isConfirmed) ? "none" : "flex";
    for (let i = 1; i <= 5; i++) {
      const ind = document.getElementById(`smart-step-ind-${i}`);
      const badge = document.getElementById(`smart-badge-${i}`);
      if (ind && badge) {
        ind.classList.remove("active", "completed");
        if (i === targetStep) {
          ind.classList.add("active");
          badge.className = "smart-step-badge active";
          badge.innerHTML = `${i}`;
        } else if (i < targetStep || isConfirmed) {
          ind.classList.add("completed");
          badge.className = "smart-step-badge completed";
          badge.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`;
        } else {
          badge.className = "smart-step-badge";
          badge.innerHTML = `${i}`;
        }
      }
    }
  }

  // If entering Step 3, refresh the flexible match; exact selections stay fixed.
  if (targetStep === 3 && window.FlyvisFlightChoice?.getTrackingSelection().mode === 'preferences') {
    const matches = window.FlyvisFlightChoice.matchingFlights();
    if (!matches.length) {
      goToFunnelStep(2);
      alert('No flights match your current preferences. Adjust them or select a specific flight.');
      return;
    }
    FlyvisOtaState.selectedFlightForBooking = window.FlyvisFlightChoice.prepareFlight(matches[0]);
  }
  // If entering Step 3, ensure both historical intel and fare card are rendered
  if (targetStep === 3) {
    const flight = FlyvisOtaState.selectedFlightForBooking || (FlyvisOtaState.rawFlights && FlyvisOtaState.rawFlights[0]);
    if (flight) {
      renderSmartStep3EligibilityBanner();
      renderSmartStep3HistoricalIntel(flight);
      renderSmartLowestFareCard(flight);

    }
  }

  if (targetStep === 5) renderSmartStep5ReviewSummary();

  window.FlyvisFlightChoice?.syncSearchView(targetStep);
  window.FlyvisFareReview?.playEntrance(targetStep, previousFunnelStep);

  // Always pin scroll to top so direct header stepper and single-frame content are completely visible without occlusion
  window.scrollTo({ top: 0, behavior: "instant" });
}

async function handleStep1Continue() {
  const origHidden = document.getElementById("ota-orig-code");
  const destHidden = document.getElementById("ota-dest-code");
  const origInput = document.getElementById("ota-orig-input");
  const destInput = document.getElementById("ota-dest-input");
  const depInput = document.getElementById("ota-departure-date");
  const retInput = document.getElementById("ota-return-date");

  let origCode = resolveAirport(origInput ? origInput.value : null, origHidden?.value || "DEL");
  let destCode = resolveAirport(destInput ? destInput.value : null, destHidden?.value || "DXB");
  const depDate = depInput?.value || FlyvisOtaState.route.departureDate || "2026-10-25";
  const retDate = "";   // one-way only (Zaid, 10 Nov 2026)

  // Reject past departure dates
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (depDate && new Date(depDate + 'T00:00:00') < today) {
    alert("Departure date cannot be in the past. Please select an upcoming date.");
    return;
  }

  if (!origCode || !destCode) {
    alert("Please select both origin and destination airports.");
    return;
  }
  if (origCode === destCode) {
    alert("Origin and Destination cannot be the same airport. Please choose different airports.");
    return;
  }

  const origObj = OTA_AIRPORTS.find(a => a.code === origCode);
  const destObj = OTA_AIRPORTS.find(a => a.code === destCode);
  const origCity = origObj ? origObj.city : origCode;
  const destCity = destObj ? destObj.city : destCode;

  if (FlyvisOtaState.route.origCode !== origCode || FlyvisOtaState.route.destCode !== destCode || FlyvisOtaState.route.departureDate !== depDate) {
    FlyvisOtaState.selectedFlightForBooking = null;
    FlyvisOtaState.flightChoice = null;
    FlyvisOtaState.trackingSelection = null;
    FlyvisOtaState.alertFlightTarget = null;
  }
  FlyvisOtaState.route.origCode = origCode;
  FlyvisOtaState.route.destCode = destCode;
  FlyvisOtaState.route.origName = origCity;
  FlyvisOtaState.route.destName = destCity;
  FlyvisOtaState.route.departureDate = depDate;
  FlyvisOtaState.route.returnDate = retDate;

  // Reuse flights already loaded for this route and date
  const hasMatchingFlights = FlyvisOtaState.rawFlights && 
    FlyvisOtaState.rawFlights.length > 0 &&
    FlyvisOtaState.rawFlights[0]?.orig === origCode &&
    FlyvisOtaState.rawFlights[0]?.dest === destCode &&
    (!FlyvisOtaState.rawFlights[0]?.departureDate || FlyvisOtaState.rawFlights[0]?.departureDate === depDate);

  if (!hasMatchingFlights) {
    const scanner = document.getElementById("ota-scanner-overlay");
    const counterEl = document.getElementById("ota-results-counter");
    if (scanner) scanner.style.display = "flex";
    if (counterEl) counterEl.textContent = `Finding flights for ${origCode} → ${destCode}...`;

    try {
      // TripJack fares (saved per route + date and shared by every customer); see js/fv-fares.js
      const result = await window.FlyvisFares.search(origCode, destCode, depDate, { pax: window.FlyvisPax.current() });
      if (result.ok && result.flights.length > 0) {
        FlyvisOtaState.liveFaresUnavailable = null;
        FlyvisOtaState.rawFlights = result.flights;
      } else {
        FlyvisOtaState.rawFlights = markLiveFaresUnavailable(origCode, destCode, depDate);
      }
    } catch (err) {
      console.warn("Live scraper fetch notice:", err);
      FlyvisOtaState.rawFlights = markLiveFaresUnavailable(origCode, destCode, depDate);
    } finally {
      if (scanner) scanner.style.display = "none";
    }
  }

  // Update Step 2 Route Summaries
  const prefRouteSummary = document.getElementById("smart-pref-route-summary");
  const prefDetailsSummary = document.getElementById("smart-pref-details-summary");
  const prefDepDate = document.getElementById("pref-departure-date");

  const travelersCount = FlyvisOtaState.route.travelers || 1;
  const cabinName = FlyvisOtaState.route.cabinClass === "business" ? "Business Class"
    : FlyvisOtaState.route.cabinClass === "premium_economy" ? "Premium Economy" : "Economy";

  if (prefRouteSummary) {
    prefRouteSummary.textContent = `${origCity} (${origCode}) → ${destCity} (${destCode})`;
  }
  if (prefDetailsSummary) {
    prefDetailsSummary.textContent = `${formatDisplayDate(depDate)} • ${travelersCount} Passenger${travelersCount > 1 ? 's' : ''} • ${cabinName}`;
  }
  if (prefDepDate) {
    prefDepDate.textContent = formatDisplayDate(depDate);
  }

  // Update departure slot prices and airlines list
  try { updateNomadiqDeparturePrices(); } catch (e) {}
  try { updateNomadiqAirlinesList(); } catch (e) {}

  if (window.FlyvisFlightChoice) window.FlyvisFlightChoice.showFlightResults();
  else goToFunnelStep(2);
}

function handleStep2ScanFlights() {
  const origCode = FlyvisOtaState.route.origCode || "DEL";
  const destCode = FlyvisOtaState.route.destCode || "DXB";
  const depDate = FlyvisOtaState.route.departureDate || "2026-10-25";

  const scanner = document.getElementById("ota-scanner-overlay");
  const scannerTitle = document.getElementById("scanner-title");
  const scannerDesc = document.getElementById("scanner-desc");

  if (scannerTitle) scannerTitle.textContent = `Scanning Real-Time Flights for ${origCode} → ${destCode}...`;
  if (scannerDesc) scannerDesc.textContent = `Finding optimal lowest locked fare matching your preferences...`;
  if (scanner) scanner.style.display = "flex";

  setTimeout(() => {
    // 1. Gather all raw candidate flights
    let candidateFlights = FlyvisOtaState.rawFlights;
    if (!candidateFlights || candidateFlights.length === 0) {
      // Never invent flights or prices: without live fares there is nothing to lock.
      FlyvisOtaState.rawFlights = markLiveFaresUnavailable(origCode, destCode, depDate);
      if (scanner) scanner.style.display = 'none';
      alert(LIVE_FARES_UNAVAILABLE_TEXT);
      return;
    }

    const pref = FlyvisOtaState.nomadiqPreferences || {};
    const prefBaggageKg = typeof pref.baggageKg === 'number' ? pref.baggageKg : 15;
    const filtered = window.FlyvisFlightChoice
      ? window.FlyvisFlightChoice.matchingFlights()
      : candidateFlights.slice().sort((a,b) => a.basePrice-b.basePrice);
    if (!filtered.length) {
      if (scanner) scanner.style.display = 'none';
      alert('No flights match your preferences. Adjust your departure window, stops or airlines, or select a specific flight from all flights.');
      return;
    }
    FlyvisOtaState.flightChoice = {
      mode: 'preferences',
      routeKey: [FlyvisOtaState.route.origCode, FlyvisOtaState.route.destCode, FlyvisOtaState.route.departureDate, FlyvisOtaState.route.returnDate || '', FlyvisOtaState.route.tripType || 'oneway', FlyvisOtaState.route.cabinClass || 'economy'].join('|')
    };
    FlyvisOtaState.alertFlightTarget = null;
    const lowestFlight = { ...filtered[0] };

    // Real fare for the chosen baggage (TripJack); no estimated add-ons
    const prepared = window.FlyvisFlightChoice ? window.FlyvisFlightChoice.prepareFlight(lowestFlight) : null;
    Object.assign(lowestFlight, prepared || {});
    lowestFlight.adjustedPrice = (prepared && prepared.adjustedPrice) || lowestFlight.basePrice;
    lowestFlight.selectedBaggageKg = prefBaggageKg;
    lowestFlight.transferProtected = document.getElementById("nomadiq-chk-protected-conn")?.checked ?? true;

    FlyvisOtaState.selectedFlightForBooking = lowestFlight;

    // Render Step 3
    const step3RouteSummary = document.getElementById("smart-step3-route-summary");
    if (step3RouteSummary) {
      step3RouteSummary.textContent = `${FlyvisOtaState.route.origName} (${origCode}) → ${FlyvisOtaState.route.destName} (${destCode}) • ${formatDisplayDate(depDate)}`;
    }

    renderSmartStep3EligibilityBanner();
    renderSmartStep3HistoricalIntel(lowestFlight);
    renderSmartLowestFareCard(lowestFlight);

    if (scanner) scanner.style.display = "none";
    goToFunnelStep(3);
  }, 1200);
}

function renderSmartStep3EligibilityBanner() {
  const container = document.getElementById("smart-step3-eligibility-banner");
  if (!container) return;

  const evalRes = evaluatePriceLockEligibility(FlyvisOtaState.route, FlyvisOtaState.rawFlights);

  if (evalRes.isEligible) {
    container.innerHTML = `
      <div class="rf-lock-banner" style="background:#F0FDF4; border:1.5px solid #86EFAC; border-radius:12px; padding:14px 18px; display:flex; align-items:flex-start; gap:12px;">
        <div style="width:36px; height:36px; border-radius:50%; background:#DCFCE7; color:#166534; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>
        </div>
        <div style="flex:1;">
          <div style="font-size:13.5px; font-weight:800; color:#166534; display:flex; align-items:center; gap:8px;">
            <span>Price lock is on</span>
            <span class="rf-lead-pill" style="font-size:10px; font-weight:800; background:#DCFCE7; color:#15803D; padding:2px 8px; border-radius:6px; border:1px solid #BBF7D0;">${evalRes.leadDays} days to go</span>
          </div>
          <div style="font-size:12px; color:#15803D; margin-top:3px; line-height:1.45;">
            You pay today’s fare. We watch this flight and book it at the best moment, and if the airline’s price rises before then, Flyvo covers it, however big the rise.
          </div>
        </div>
      </div>
    `;
  } else if (evalRes.status === 'SURGE_WINDOW') {
    container.innerHTML = `
      <div class="rf-lock-banner" style="background:#F0FDF4; border:1.5px solid #86EFAC; border-radius:12px; padding:14px 18px; display:flex; align-items:flex-start; gap:12px;">
        <div style="width:36px; height:36px; border-radius:50%; background:#DCFCE7; color:#166534; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
        </div>
        <div style="flex:1;">
          <div style="font-size:13.5px; font-weight:800; color:#166534; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <span>${escapeHtml(evalRes.title)}</span>
            <span class="rf-lead-pill" style="font-size:10px; font-weight:800; background:#DCFCE7; color:#15803D; padding:2px 8px; border-radius:6px; border:1px solid #BBF7D0;">${evalRes.leadDays} day${evalRes.leadDays === 1 ? '' : 's'} to go</span>
          </div>
          <div style="font-size:12px; color:#15803D; margin-top:3px; line-height:1.45;">${escapeHtml(evalRes.reason)}</div>
        </div>
      </div>
    `;
  } else {
    container.innerHTML = `
      <div style="background:#FFFBEB; border:1.5px solid #ffe38f; border-radius:12px; padding:14px 18px; display:flex; align-items:flex-start; gap:12px;">
        <div style="width:36px; height:36px; border-radius:50%; background:#FEF3C7; color:#B45309; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        </div>
        <div style="flex:1;">
          <div style="font-size:13.5px; font-weight:800; color:#92400E;">
            ${escapeHtml(evalRes.title)}
          </div>
          <div style="font-size:12px; color:#78350F; margin-top:3px; line-height:1.45;">
            ${escapeHtml(evalRes.reason)} Instant checkout at the locked rate guarantees your seat before imminent airline tariff escalation.
          </div>
        </div>
      </div>
    `;
  }
}

window.FlyvisStep3ChartState = {
  data: [],
  basePrice: 5000,
  currentFare: 15765,
  lowestFare: 14678,
  flight: null
};

// Authentic recorded daily past days data from Flyvo live quote intelligence
const REAL_ROUTE_DAILY_HISTORY = {
  "DEL-DXB": [
    { date: "2026-09-25", price: 14678 },
    { date: "2026-09-26", price: 16015 },
    { date: "2026-09-27", price: 16015 },
    { date: "2026-09-28", price: 16010 },
    { date: "2026-09-29", price: 14900 },
    { date: "2026-09-30", price: 16177 },
    { date: "2026-10-01", price: 16016 }
  ],
  "BOM-DEL": [
    { date: "2026-09-25", price: 5720 },
    { date: "2026-09-26", price: 5841 },
    { date: "2026-09-27", price: 5973 },
    { date: "2026-09-28", price: 5720 },
    { date: "2026-09-29", price: 6286 },
    { date: "2026-09-30", price: 6051 },
    { date: "2026-10-01", price: 6346 }
  ],
  "DEL-BOM": [
    { date: "2026-09-25", price: 6083 },
    { date: "2026-09-26", price: 6083 },
    { date: "2026-09-27", price: 6083 },
    { date: "2026-09-28", price: 6083 },
    { date: "2026-09-29", price: 6083 },
    { date: "2026-09-30", price: 6083 },
    { date: "2026-10-01", price: 6314 }
  ],
  "BLR-DEL": [
    { date: "2026-09-25", price: 6512 },
    { date: "2026-09-26", price: 6720 },
    { date: "2026-09-27", price: 6650 },
    { date: "2026-09-28", price: 6512 },
    { date: "2026-09-29", price: 6890 },
    { date: "2026-09-30", price: 6710 },
    { date: "2026-10-01", price: 6620 }
  ]
};

function buildRealPastDaysFareData(origCode, destCode, carrierCode, currentFare) {
  const routeKey = `${origCode}-${destCode}`;
  const baseHistory = REAL_ROUTE_DAILY_HISTORY[routeKey] || REAL_ROUTE_DAILY_HISTORY["DEL-DXB"];

  const points = baseHistory.map((item, idx) => {
    const d = new Date(item.date + "T00:00:00");
    return {
      index: idx,
      dateObj: d,
      dateIso: item.date,
      dateShort: d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' }),
      dateFull: d.toLocaleDateString('en-GB', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
      label: d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' }),
      fare: item.price
    };
  });

  // Include Today's live fare
  const today = new Date();
  const todayIso = today.toISOString().split('T')[0];
  const lastPoint = points[points.length - 1];
  if (lastPoint && lastPoint.dateIso === todayIso) {
    lastPoint.fare = currentFare;
    lastPoint.label = "Today";
  } else {
    points.push({
      index: points.length,
      dateObj: today,
      dateIso: todayIso,
      dateShort: "Today",
      dateFull: today.toLocaleDateString('en-GB', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
      label: "Today",
      fare: currentFare
    });
  }

  return points;
}

function fetchAndSyncLivePriceHistory(origCode, destCode, carrierCode) {
  return window.FlyvisFareReview?.fetchHistory(origCode, destCode, carrierCode);
}
function renderShadcnChartSvg() { return window.FlyvisFareReview?.renderChart(); }
window.renderShadcnChartSvg = renderShadcnChartSvg;
function renderSmartStep3HistoricalIntel(flight) { return window.FlyvisFareReview?.renderHistory(flight); }
function renderSmartLowestFareCard(flight) { return window.FlyvisFareReview?.renderTicket(flight); }

function handleStep3Proceed() {
  // Pre-load step 4 traveler section
  try { initModalTravelerSection(); } catch(e) {}

  // Passport badge if available
  try {
    if (FlyvisOtaState.modalTravelers?.[0]?.docAttachment) {
      const doc = FlyvisOtaState.modalTravelers[0].docAttachment;
      const badge = document.getElementById("direct-passport-uploaded-badge");
      const nameLabel = document.getElementById("direct-passport-filename");
      if (badge && nameLabel) {
        nameLabel.textContent = `${doc.name}${doc.size ? ` (${doc.size})` : ''} • Attached`;
        badge.style.display = "flex";
      }
    }
  } catch(e) {}

  // The standard controller also synchronizes the selected search branch.
  triggerStep3FareLockSequence(() => goToFunnelStep(4));
}

function createOttoLockParticles(target, count = 12, emojis = ['✨', '🔒', '🔑']) {
  try {
    if (!target) return;
    const rect = target.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      p.className = 'otto-flying-particle';
      p.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      p.style.cssText = `
        position: fixed;
        left: ${rect.left + rect.width / 2}px;
        top: ${rect.top + rect.height / 2}px;
        font-size: ${14 + Math.random() * 12}px;
        pointer-events: none;
        z-index: 99999;
        transform: translate(-50%, -50%) scale(0.5);
        transition: transform 0.75s cubic-bezier(0.2, 0.9, 0.3, 1), opacity 0.75s ease-out;
      `;
      document.body.appendChild(p);

      const angle = Math.random() * Math.PI * 2;
      const dist = 35 + Math.random() * 70;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist - 25;

      requestAnimationFrame(() => {
        p.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1.15)`;
        p.style.opacity = '0';
      });

      setTimeout(() => {
        try { p.remove(); } catch(e) {}
      }, 800);
    }
  } catch (err) {
    console.warn("createOttoLockParticles error:", err);
  }
}

function triggerStep3FareLockSequence(callback) {
  if (window.FlyvisFareReview) return window.FlyvisFareReview.transitionToTraveler(callback);
  if (typeof callback === 'function') callback();
}

let ottoBeachQuoteIdx = 0;
function triggerOttoBeachKeyFun() {
  if (typeof window.playVaultLockSound === 'function') {
    window.playVaultLockSound();
  }

  const beachFig = document.querySelector('.otto-beach-chair-img');
  if (beachFig) {
    beachFig.classList.remove('key-wiggle');
    void beachFig.offsetWidth;
    beachFig.classList.add('key-wiggle');
    createOttoLockParticles(beachFig, 14, ['🔑', '✨', '🏖️', '🪙', '⭐']);
  }

  const flight = FlyvisOtaState.selectedFlightForBooking;
  const priceBase = flight?.adjustedPrice || flight?.basePrice || 5000;
  const fin = computeFlightFintechPrice(priceBase);
  const lockedPrice = fin.netPrice.toLocaleString('en-IN');

  const quotes = [
    `🔑 <strong>*Clink-clink!*</strong> Got the master key right here! Click <strong>'Lock This Fare & Enter Traveller Details'</strong> below to lock in this fare!`,
    `🏖️ <strong>Total Peace of Mind!</strong> While you pack your sunglasses, your fare stays locked at <strong>₹${lockedPrice}</strong>.`,
    `🛡️ <strong>Price locked!</strong> If the airline raises the fare before we book, Flyvo covers the difference. You never pay more.`
  ];

  const dialogue = document.getElementById('otto-beach-dialogue-text');
  if (dialogue) {
    dialogue.innerHTML = quotes[ottoBeachQuoteIdx % quotes.length];
    ottoBeachQuoteIdx++;
    dialogue.style.transform = 'scale(1.02)';
    setTimeout(() => { dialogue.style.transform = ''; }, 200);
  }
}
window.triggerOttoBeachKeyFun = triggerOttoBeachKeyFun;
window.triggerOttoLockPadlockFun = triggerOttoBeachKeyFun;

function animateStep3PriceOdometer(startPrice, endPrice) {
  const el = document.getElementById('step3-locked-price-val');
  const badge = document.getElementById('step3-savings-badge');
  if (!el) return;

  const start = typeof startPrice === 'number' ? startPrice : parseInt(el.dataset.base || '20080', 10);
  const end = typeof endPrice === 'number' ? endPrice : parseInt(el.dataset.final || '16767', 10);

  if (isNaN(start) || isNaN(end) || start === end) {
    if (badge) badge.classList.add('bounce-pop');
    return;
  }

  el.classList.add('is-dropping');
  const duration = 750;
  const startTime = performance.now();
  let lastTick = 0;

  function update(currentTime) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    // Ease out cubic
    const ease = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(start - (start - end) * ease);

    el.textContent = `₹${current.toLocaleString('en-IN')}`;

    if (currentTime - lastTick > 55 && progress < 0.95) {
      lastTick = currentTime;
      if (typeof window.playPriceTickSound === 'function') {
        window.playPriceTickSound();
      }
    }

    if (progress < 1) {
      requestAnimationFrame(update);
    } else {
      el.textContent = `₹${end.toLocaleString('en-IN')}`;
      el.classList.remove('is-dropping');

      if (badge) {
        badge.classList.remove('bounce-pop');
        void badge.offsetWidth;
        badge.classList.add('bounce-pop');
        createOttoLockParticles(badge, 8, ['🪙', '✨', '💸']);
      }
      if (typeof window.playCoinDropChime === 'function') {
        window.playCoinDropChime();
      }
    }
  }

  requestAnimationFrame(update);
}

// Removed 10 Nov 2026 (Zaid): the price-history scrubber and "surge / drop" simulator showed made-up figures
// ("lowest 8th percentile", "Airline Surged +₹5,000 Overnight", "Zero surge risk"). They were no longer on the page.

function initStep3LowestFareFun() {
  // Trigger entrance odometer countdown from standard retail benchmark down to locked rate
  const el = document.getElementById('step3-locked-price-val');
  if (el) {
    const base = parseInt(el.dataset.base || '20080', 10);
    const finalPrice = parseInt(el.dataset.final || '16767', 10);
    animateStep3PriceOdometer(base, finalPrice);
  }

  // Playful entrance jiggle of Otto's golden padlock
  setTimeout(() => {
    const fig = document.querySelector('#otto-companion-step-3 .otto-mascot-fig-img');
    if (fig) {
      fig.classList.add('otto-padlock-jiggling');
      if (typeof window.playKeyJingleSound === 'function') {
        window.playKeyJingleSound();
      }
      setTimeout(() => fig.classList.remove('otto-padlock-jiggling'), 450);
    }
  }, 400);
}

// Global window exposures
window.initStep3LowestFareFun = initStep3LowestFareFun;
window.animateStep3PriceOdometer = animateStep3PriceOdometer;
window.triggerStep3FareLockSequence = triggerStep3FareLockSequence;
window.triggerOttoLockPadlockFun = triggerOttoLockPadlockFun;
window.createOttoLockParticles = createOttoLockParticles;

function validateTravelerDetailsForFunnel() {
  syncDomToModalTravelers();
  // Every problem is shown next to its box and in one summary card (no browser pop-ups).
  if (window.FlyvisTraveler) {
    if (!window.FlyvisTraveler.validate()) return false;
    // A final "does this match the passport?" sheet must be confirmed before payment.
    if (!window.FlyvisTraveler.consumeReview()) {
      window.FlyvisTraveler.openReview(() => goToFunnelStep(5));
      return false;
    }
  }

  // Travel Vault Auto-Save
  const chkSaveVault = document.getElementById("modal-chk-save-vault");
  if (chkSaveVault && chkSaveVault.checked) {
    try {
      // To the customer's account, once per attached file (js/fv-vault-store.js). Signed out: nothing is kept.
      if (window.FlyvoVault) window.FlyvoVault.saveFromBooking(FlyvisOtaState.modalTravelers[0]);
    } catch (vErr) {
      console.warn("Vault sync notice:", vErr);
    }
  }

  return true;
}

function handleStep4Proceed() {
  // The funnel validates the traveler form before opening payment.
  goToFunnelStep(5);
}

function renderSmartStep5ReviewSummary() {
  return window.FlyvisPayment?.render();
}

function executeSmartBookingPayment() {
  // Front-end preview only. No payment, booking writes or ticket issuance.
  return window.FlyvisPayment?.submitPreview();
}

// Global modal traveler & smart funnel exports
if (typeof window !== 'undefined') {
  window.FlyvisOtaState = FlyvisOtaState;
  window.openFlightBookingModal = openFlightBookingModal;
  window.closeBookingModal = closeBookingModal;
  window.initModalTravelerSection = initModalTravelerSection;
  window.renderModalTravelerCards = renderModalTravelerCards;
  window.syncModalPaxField = syncModalPaxField;
  window.addNewCoTravelerModalCard = addNewCoTravelerModalCard;
  window.removeCoTravelerModalCard = removeCoTravelerModalCard;
  window.toggleTravelerVaultFill = toggleTravelerVaultFill;
  window.handleModalPaxFileUpload = handleModalPaxFileUpload;
  window.removeModalPaxFile = removeModalPaxFile;
  window.executeWhatsAppBookingFromModal = executeWhatsAppBookingFromModal;
  window.goToBookingStep = goToBookingStep;
  window.goPreviousBookingStep = goPreviousBookingStep;
  window.selectPaymentMethod = selectPaymentMethod;
  window.handleDirectPassportUpload = handleDirectPassportUpload;
  window.removeDirectPassportUpload = removeDirectPassportUpload;
  window.executeNativeBooking = executeNativeBooking;
  window.previewPaxPassportDoc = previewPaxPassportDoc;
  window.closePaxPassportPreview = closePaxPassportPreview;

  // Smart 5-Step Funnel Exports
  window.escapeHtml = escapeHtml;
  window.goToFunnelStep = goToFunnelStep;
  window.handleStep1Continue = handleStep1Continue;
  window.handleStep2ScanFlights = handleStep2ScanFlights;
  window.renderSmartStep3EligibilityBanner = renderSmartStep3EligibilityBanner;
  window.renderSmartLowestFareCard = renderSmartLowestFareCard;
  window.handleStep3Proceed = handleStep3Proceed;
  window.handleStep4Proceed = handleStep4Proceed;
  window.renderSmartStep5ReviewSummary = renderSmartStep5ReviewSummary;
  window.executeSmartBookingPayment = executeSmartBookingPayment;
  window.validateTravelerDetailsForFunnel = validateTravelerDetailsForFunnel;
}
