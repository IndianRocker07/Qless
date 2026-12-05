import type { DB, Heatmap, Service, SlotWindow, Ticket } from "@/lib/types";

const MINUTE = 60_000;

function iso(offsetMs: number) {
  return new Date(Date.now() + offsetMs).toISOString();
}

function buildSlots(serviceId: string, seed: number): SlotWindow[] {
  const slots: SlotWindow[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let day = 0; day < 7; day++) {
    for (let hour = 9; hour <= 17; hour++) {
      const start = new Date(today);
      start.setDate(start.getDate() + day);
      start.setHours(hour, 0, 0, 0);
      const end = new Date(start.getTime() + 60 * MINUTE);
      const booked = (day * 5 + hour * 3 + seed * 4) % 17;
      slots.push({
        id: `slot-${serviceId}-${start.toISOString().slice(0, 10)}-${hour}`,
        serviceId,
        start: start.toISOString(),
        end: end.toISOString(),
        capacity: 20,
        booked,
      });
    }
  }
  return slots;
}

function buildHeatmap(): Heatmap {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const hours = [9, 10, 11, 12, 13, 14, 15, 16, 17];
  const peak = [8, 32, 72, 88, 46, 64, 90, 70, 30];
  const values = days.map((_, day) =>
    hours.map((_, hour) => {
      const base = peak[hour] ?? 20;
      const dayFactor = day === 6 ? 0.35 : day === 5 ? 0.7 : 1;
      const wobble = ((day * 13 + hour * 7) % 17) - 8;
      return Math.max(4, Math.min(100, Math.round(base * dayFactor + wobble)));
    })
  );
  return { days, hours, values };
}

function token(prefix: string, n: number) {
  return `${prefix}-${String(n).padStart(3, "0")}`;
}

export function createSeed(): DB {
  const branchId = "branch-demo";

  const updateService: Service = {
    id: "svc-aadhaar-update",
    branchId,
    name: "Aadhaar – Update",
    description:
      "Update your address, phone number or name on Aadhaar. Keep your documents ready — the counter verifies originals only.",
    prefix: "U",
    mode: "hybrid",
    avgMinutes: 8,
    requirements: [
      "Your Aadhaar card (original)",
      "One address proof — electricity bill, rent agreement or bank passbook",
      "Mobile number linked to Aadhaar",
    ],
    requireAck: true,
    geofenceOnJoin: true,
    geofenceOnBook: false,
    geofenceOnCheckIn: true,
    geofenceRadius: 500,
    deniedPolicy: "block",
    ratioBooked: 2,
    ratioWalkIn: 1,
    deferPlaces: 3,
    maxDefers: 1,
    graceMinutes: 10,
    noShowPolicy: "grace",
    active: true,
  };

  const newService: Service = {
    id: "svc-aadhaar-new",
    branchId,
    name: "Aadhaar – New Enrolment",
    description:
      "First-time Aadhaar enrolment, including biometrics. Children below 5 need a guardian present.",
    prefix: "N",
    mode: "walk_in",
    avgMinutes: 12,
    requirements: ["Proof of identity", "Proof of address", "Date of birth proof"],
    requireAck: true,
    geofenceOnJoin: true,
    geofenceOnBook: false,
    geofenceOnCheckIn: true,
    geofenceRadius: 500,
    deniedPolicy: "block",
    ratioBooked: 1,
    ratioWalkIn: 1,
    deferPlaces: 3,
    maxDefers: 1,
    graceMinutes: 10,
    noShowPolicy: "grace",
    active: true,
  };

  const panService: Service = {
    id: "svc-pan",
    branchId,
    name: "PAN Correction",
    description:
      "Fix a spelling mistake or update your name on PAN. Book a slot so the officer can keep the paperwork ready.",
    prefix: "P",
    mode: "slots",
    avgMinutes: 15,
    requirements: ["Existing PAN card", "Proof of name change (marriage certificate or gazette)"],
    requireAck: false,
    geofenceOnJoin: false,
    geofenceOnBook: false,
    geofenceOnCheckIn: false,
    geofenceRadius: 500,
    deniedPolicy: "allow_flagged",
    ratioBooked: 1,
    ratioWalkIn: 1,
    deferPlaces: 2,
    maxDefers: 1,
    graceMinutes: 15,
    noShowPolicy: "grace",
    active: true,
  };

  const slots = [
    ...buildSlots(updateService.id, 1),
    ...buildSlots(panService.id, 3),
  ];

  const nextWindow = (serviceId: string) => {
    const now = Date.now();
    return (
      slots.find(
        (s) => s.serviceId === serviceId && new Date(s.end).getTime() > now
      ) ?? null
    );
  };

  const updateWindow = nextWindow(updateService.id);
  const panWindow = nextWindow(panService.id);

  const tickets: Ticket[] = [
    {
      id: "t-u038",
      branchId,
      serviceId: updateService.id,
      token: token("U", 38),
      userId: "9000000001",
      userName: "Ravi Kumar",
      userPhone: "9000000001",
      type: "booking",
      lane: "booked",
      status: "served",
      createdAt: iso(-320 * MINUTE),
      orderAt: iso(-320 * MINUTE),
      checkedInAt: iso(-300 * MINUTE),
      servedAt: iso(-285 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u039",
      branchId,
      serviceId: updateService.id,
      token: token("U", 39),
      userId: "9000000009",
      userName: "Gopal Krishnan",
      userPhone: "9000000009",
      type: "walk_in",
      lane: "walk_in",
      status: "served",
      createdAt: iso(-260 * MINUTE),
      orderAt: iso(-260 * MINUTE),
      servedAt: iso(-190 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u041",
      branchId,
      serviceId: updateService.id,
      token: token("U", 41),
      userId: "9000000011",
      userName: "Ravi Kumar",
      userPhone: "9000000011",
      type: "walk_in",
      lane: "walk_in",
      status: "called",
      createdAt: iso(-54 * MINUTE),
      orderAt: iso(-54 * MINUTE),
      calledAt: iso(-2 * MINUTE),
      counterId: "counter-1",
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u042",
      branchId,
      serviceId: updateService.id,
      token: token("U", 42),
      userId: "9000000012",
      userName: "Anita Sharma",
      userPhone: "9000000012",
      type: "walk_in",
      lane: "walk_in",
      status: "waiting",
      createdAt: iso(-42 * MINUTE),
      orderAt: iso(-42 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u043",
      branchId,
      serviceId: updateService.id,
      token: token("U", 43),
      userId: "9000000013",
      userName: "Mohammed Irfan",
      userPhone: "9000000013",
      type: "walk_in",
      lane: "walk_in",
      status: "waiting",
      createdAt: iso(-36 * MINUTE),
      orderAt: iso(-36 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u044",
      branchId,
      serviceId: updateService.id,
      token: token("U", 44),
      userId: "9000000014",
      userName: "Priya Nair",
      userPhone: "9000000014",
      type: "booking",
      lane: "booked",
      status: "waiting",
      createdAt: iso(-30 * MINUTE),
      orderAt: iso(-30 * MINUTE),
      checkedInAt: iso(-25 * MINUTE),
      slotId: updateWindow?.id,
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u045",
      branchId,
      serviceId: updateService.id,
      token: token("U", 45),
      userId: "9000000015",
      userName: "Sanjay Gupta",
      userPhone: "9000000015",
      type: "walk_in",
      lane: "walk_in",
      status: "waiting",
      createdAt: iso(-20 * MINUTE),
      orderAt: iso(-20 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u046",
      branchId,
      serviceId: updateService.id,
      token: token("U", 46),
      userId: "9000000016",
      userName: "Lakshmi Rao",
      userPhone: "9000000016",
      type: "booking",
      lane: "booked",
      status: "booked",
      createdAt: iso(-18 * MINUTE),
      orderAt: iso(-18 * MINUTE),
      slotId: updateWindow?.id,
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u047",
      branchId,
      serviceId: updateService.id,
      token: token("U", 47),
      userId: "9000000017",
      userName: "Deepa Menon",
      userPhone: "9000000017",
      type: "walk_in",
      lane: "walk_in",
      status: "waiting",
      createdAt: iso(-9 * MINUTE),
      orderAt: iso(-9 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-u040",
      branchId,
      serviceId: updateService.id,
      token: token("U", 40),
      userId: "9000000010",
      userName: "Farhan Ali",
      userPhone: "9000000010",
      type: "walk_in",
      lane: "walk_in",
      status: "cancelled",
      createdAt: iso(-80 * MINUTE),
      orderAt: iso(-80 * MINUTE),
      cancelledAt: iso(-70 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-n010",
      branchId,
      serviceId: newService.id,
      token: token("N", 10),
      userId: "9000000020",
      userName: "Sunita Devi",
      userPhone: "9000000020",
      type: "walk_in",
      lane: "walk_in",
      status: "served",
      createdAt: iso(-150 * MINUTE),
      orderAt: iso(-150 * MINUTE),
      servedAt: iso(-120 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-n011",
      branchId,
      serviceId: newService.id,
      token: token("N", 11),
      userId: "9000000021",
      userName: "Vikram Singh",
      userPhone: "9000000021",
      type: "walk_in",
      lane: "walk_in",
      status: "waiting",
      createdAt: iso(-22 * MINUTE),
      orderAt: iso(-22 * MINUTE),
      deferCount: 0,
      skipCount: 0,
    },
    {
      id: "t-p005",
      branchId,
      serviceId: panService.id,
      token: token("P", 5),
      userId: "9000000030",
      userName: "Neha Verma",
      userPhone: "9000000030",
      type: "booking",
      lane: "booked",
      status: "booked",
      createdAt: iso(-90 * MINUTE),
      orderAt: iso(-90 * MINUTE),
      slotId: panWindow?.id,
      deferCount: 0,
      skipCount: 0,
    },
  ];

  return {
    version: 1,
    branch: {
      id: branchId,
      slug: "demo",
      name: "Citizen Service Centre — Indiranagar",
      type: "public_service",
      address: "2nd Floor, 100 Feet Road, Indiranagar, Bengaluru 560038",
      area: "Indiranagar, Bengaluru",
      phone: "+91 80 4123 8890",
      timezone: "Asia/Kolkata",
      hoursLabel: "Mon–Sat · 9:30 am – 5:30 pm",
      announcement:
        "Aadhaar server is slow today. Update counters may run ~15 min late — thanks for your patience.",
      lat: 12.9719,
      lng: 77.6412,
      radiusMeters: 500,
    },
    services: [updateService, newService, panService],
    counters: [
      {
        id: "counter-1",
        branchId,
        name: "Counter 1",
        serviceIds: [updateService.id, newService.id],
        status: "open",
        minionId: "minion-suresh",
        currentTicketId: "t-u041",
      },
      {
        id: "counter-2",
        branchId,
        name: "Counter 2",
        serviceIds: [updateService.id],
        status: "closed",
        minionId: null,
        currentTicketId: null,
      },
      {
        id: "counter-3",
        branchId,
        name: "Counter 3",
        serviceIds: [panService.id],
        status: "closed",
        minionId: null,
        currentTicketId: null,
      },
    ],
    minions: [
      {
        id: "minion-suresh",
        branchId,
        name: "Suresh Babu",
        phone: "9876543210",
        counterIds: ["counter-1", "counter-2", "counter-3"],
        permissions: {
          canChooseService: true,
          canCallOutOfOrder: false,
          canTransfer: true,
          canCheckIn: true,
          canPauseCounter: true,
        },
      },
    ],
    tickets,
    slots,
    seq: {
      [updateService.id]: 47,
      [newService.id]: 11,
      [panService.id]: 5,
    },
    heatmap: buildHeatmap(),
  };
}

export const CROWD_NAMES = [
  "Arjun Mehta",
  "Kavya Iyer",
  "Rahul Das",
  "Sneha Patil",
  "Imran Sheikh",
  "Pooja Reddy",
  "Nikhil Joshi",
  "Meera Pillai",
];
