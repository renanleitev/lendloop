import { internalMutation } from "./_generated/server";

/**
 * Optional local development seed script.
 * Run with: `npx convex run seed:seedDemoData`
 *
 * Idempotent: skips if demo users already exist.
 * Creates realistic neighborhood tools AND one overdue approved loan so you can
 * immediately test both the public board and the n8n Overdue Reminders workflow!
 */
export const seedDemoData = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existingMaya = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", "seed_maya_chen"))
      .unique();

    if (existingMaya) {
      return { seeded: false, message: "Demo data already exists." };
    }

    const now = Date.now();

    const mayaId = await ctx.db.insert("users", {
      clerkId: "seed_maya_chen",
      name: "Maya Chen",
      email: "maya.chen@lendloop.local",
      role: "user",
      isTrustedLender: true,
      createdAt: now - 14 * 86_400_000,
      updatedAt: now - 14 * 86_400_000,
    });

    const samId = await ctx.db.insert("users", {
      clerkId: "seed_sam_patel",
      name: "Sam Patel",
      email: "sam.patel@lendloop.local",
      role: "user",
      isTrustedLender: false,
      createdAt: now - 10 * 86_400_000,
      updatedAt: now - 10 * 86_400_000,
    });

    const elenaId = await ctx.db.insert("users", {
      clerkId: "seed_elena_rossi",
      name: "Elena Rossi",
      email: "elena.rossi@lendloop.local",
      role: "user",
      isTrustedLender: true,
      createdAt: now - 7 * 86_400_000,
      updatedAt: now - 7 * 86_400_000,
    });

    const drillId = await ctx.db.insert("tools", {
      name: "DeWalt 20V Cordless Hammer Drill",
      category: "power_tools",
      condition: "like_new",
      description:
        "Includes two charged 5Ah batteries, charger, and masonry/wood bit set. Great for shelves and drywall anchors.",
      ownerId: mayaId,
      isDeleted: false,
      createdAt: now - 12 * 86_400_000,
      updatedAt: now - 12 * 86_400_000,
    });

    await ctx.db.insert("tools", {
      name: "Electric Pressure Washer (2100 PSI)",
      category: "garden",
      condition: "good",
      description:
        "Perfect for patio stone, deck boards, and siding. Comes with 25ft hose and 3 quick-connect nozzles.",
      ownerId: mayaId,
      isDeleted: false,
      createdAt: now - 9 * 86_400_000,
      updatedAt: now - 9 * 86_400_000,
    });

    await ctx.db.insert("tools", {
      name: "KitchenAid Stand Mixer + Pasta Attachment",
      category: "kitchen",
      condition: "like_new",
      description:
        "5-quart Artisan mixer with dough hook, whisk, paddle, and stainless pasta roller. Please hand-wash attachments.",
      ownerId: elenaId,
      isDeleted: false,
      createdAt: now - 6 * 86_400_000,
      updatedAt: now - 6 * 86_400_000,
    });

    await ctx.db.insert("tools", {
      name: "4-Person Waterproof Dome Tent",
      category: "camping",
      condition: "good",
      description:
        "Easy 10-minute setup with rainfly, footprint tarp, and aluminum stakes. Fits 4 sleeping pads comfortably.",
      ownerId: samId,
      isDeleted: false,
      createdAt: now - 5 * 86_400_000,
      updatedAt: now - 5 * 86_400_000,
    });

    await ctx.db.insert("tools", {
      name: "OBD-II Bluetooth Car Diagnostic Scanner",
      category: "automotive",
      condition: "like_new",
      description:
        "Reads and clears check-engine codes on 1996+ vehicles. Pairs with free iOS/Android scanner apps.",
      ownerId: elenaId,
      isDeleted: false,
      createdAt: now - 3 * 86_400_000,
      updatedAt: now - 3 * 86_400_000,
    });

    await ctx.db.insert("tools", {
      name: "Folding Telescoping Extension Ladder (12.5 ft)",
      category: "home_repair",
      condition: "good",
      description:
        "Collapses down to 3 ft to fit in any car trunk. Ideal for gutters, light fixtures, and ceiling painting.",
      ownerId: samId,
      isDeleted: false,
      createdAt: now - 2 * 86_400_000,
      updatedAt: now - 2 * 86_400_000,
    });

    // Create one overdue approved loan so the n8n Overdue Reminders workflow can be tested immediately
    const fiveDaysAgo = new Date(now - 5 * 86_400_000).toISOString().slice(0, 10);
    const twoDaysAgo = new Date(now - 2 * 86_400_000).toISOString().slice(0, 10);

    const overdueLoanId = await ctx.db.insert("loans", {
      toolId: drillId,
      toolNameSnapshot: "DeWalt 20V Cordless Hammer Drill",
      lenderId: mayaId,
      borrowerId: samId,
      startDate: fiveDaysAgo,
      endDate: twoDaysAgo,
      note: "Installing floating shelves in the nursery — thanks Maya!",
      status: "approved",
      decidedAt: now - 6 * 86_400_000,
      reminderCount: 0,
      createdAt: now - 6 * 86_400_000,
      updatedAt: now - 6 * 86_400_000,
    });

    await ctx.db.insert("automationEvents", {
      idempotencyKey: `seed:req:${overdueLoanId}:approved`,
      loanId: overdueLoanId,
      workflow: "request_notification",
      eventType: "loan.approved",
      status: "sent",
      channel: "email",
      summary: "Approval notification sent to borrower",
      attempts: 1,
      createdAt: now - 6 * 86_400_000,
      updatedAt: now - 6 * 86_400_000,
    });

    return {
      seeded: true,
      message:
        "Seeded 3 demo neighbors, 6 neighborhood tools, and 1 overdue loan for n8n testing.",
    };
  },
});
