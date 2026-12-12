from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import utc_now
from app.models import (
    Contact,
    Conversation,
    ConversationMember,
    Message,
    MessageReceipt,
    User,
)


def _create_message_with_receipts(
    db: Session,
    conversation: Conversation,
    sender: User | None,
    body: str,
    created_at,
    client_id: str,
    msg_type: str = "text",
    recipient_ids: list[int] | None = None,
    delivered_for: set[int] | None = None,
    read_for: set[int] | None = None,
) -> Message:
    """Helper to insert a seeded message plus its per-recipient receipts."""
    msg = Message(
        conversation_id=conversation.id,
        sender_id=sender.id if sender else None,
        client_id=client_id,
        type=msg_type,
        body=body,
        created_at=created_at,
    )
    db.add(msg)
    db.flush()

    if msg_type == "text" and recipient_ids:
        delivered_set = delivered_for or set()
        read_set = read_for or set()
        for uid in recipient_ids:
            read_at = created_at + timedelta(seconds=20) if uid in read_set else None
            # A read message must also have a delivered_at timestamp
            delivered_at = (
                created_at + timedelta(seconds=5)
                if (uid in delivered_set or uid in read_set)
                else None
            )
            db.add(
                MessageReceipt(
                    message_id=msg.id,
                    user_id=uid,
                    delivered_at=delivered_at,
                    read_at=read_at,
                )
            )

    conversation.last_message_id = msg.id
    conversation.last_activity_at = created_at
    return msg


def seed_database(db: Session) -> bool:
    """Populate demo users, contacts, direct chats, and groups if DB is empty.

    Returns True if seed data was inserted, False if data already existed.
    """
    existing_user = db.scalar(select(User.id).limit(1))
    if existing_user is not None:
        return False

    now = utc_now()

    # 1. Create 7 users (including demo user +911234567890)
    demo = User(
        phone_number="+911234567890",
        username="aryan",
        display_name="Aryan Sharma",
        about="Building Signal clone",
        avatar_color="blue",
        is_online=True,
        last_seen_at=now,
        created_at=now - timedelta(days=10),
    )
    priya = User(
        phone_number="+919876543210",
        username="priya",
        display_name="Priya Nair",
        about="Coffee & distributed systems",
        avatar_color="teal",
        is_online=True,
        last_seen_at=now,
        created_at=now - timedelta(days=9),
    )
    rohan = User(
        phone_number="+919811122233",
        username="rohan",
        display_name="Rohan Verma",
        about="At the gym",
        avatar_color="purple",
        is_online=False,
        last_seen_at=now - timedelta(minutes=25),
        created_at=now - timedelta(days=8),
    )
    maya = User(
        phone_number="+919822233344",
        username="maya",
        display_name="Maya Patel",
        about="Design & typography",
        avatar_color="pink",
        is_online=False,
        last_seen_at=now - timedelta(hours=2),
        created_at=now - timedelta(days=7),
    )
    kabir = User(
        phone_number="+919833344455",
        username="kabir",
        display_name="Kabir Mehta",
        about="Available",
        avatar_color="orange",
        is_online=True,
        last_seen_at=now,
        created_at=now - timedelta(days=6),
    )
    sneha = User(
        phone_number="+919844455566",
        username="sneha",
        display_name="Sneha Rao",
        about="In a meeting",
        avatar_color="green",
        is_online=False,
        last_seen_at=now - timedelta(days=1),
        created_at=now - timedelta(days=5),
    )
    dev = User(
        phone_number="+919855566677",
        username="dev",
        display_name="Dev Kapoor",
        about="Hey there! I am using Signal.",
        avatar_color="indigo",
        is_online=False,
        last_seen_at=now - timedelta(days=3),
        created_at=now - timedelta(days=4),
    )

    db.add_all([demo, priya, rohan, maya, kabir, sneha, dev])
    db.flush()

    # 2. Create contacts for demo user and friends
    db.add_all(
        [
            Contact(owner_id=demo.id, contact_user_id=priya.id),
            Contact(owner_id=demo.id, contact_user_id=rohan.id),
            Contact(owner_id=demo.id, contact_user_id=maya.id),
            Contact(owner_id=demo.id, contact_user_id=kabir.id),
            Contact(owner_id=demo.id, contact_user_id=sneha.id),
            Contact(owner_id=priya.id, contact_user_id=demo.id),
            Contact(owner_id=priya.id, contact_user_id=kabir.id),
            Contact(owner_id=rohan.id, contact_user_id=demo.id),
        ]
    )

    # 3. Direct chat 1: Demo <-> Priya (mixed read + 2 unread messages from Priya)
    dm_priya = Conversation(
        type="direct",
        direct_key=f"{min(demo.id, priya.id)}:{max(demo.id, priya.id)}",
        created_by=demo.id,
        created_at=now - timedelta(days=2),
        last_activity_at=now - timedelta(minutes=4),
    )
    db.add(dm_priya)
    db.flush()

    m_p1 = _create_message_with_receipts(
        db, dm_priya, demo,
        "Hey Priya! Ready for the distributed systems lab?",
        now - timedelta(days=1, hours=3),
        "seed-p-1",
        recipient_ids=[priya.id],
        read_for={priya.id},
    )
    m_p2 = _create_message_with_receipts(
        db, dm_priya, priya,
        "Almost! Just fixing a bug in the Raft log.",
        now - timedelta(days=1, hours=2, minutes=50),
        "seed-p-2",
        recipient_ids=[demo.id],
        read_for={demo.id},
    )
    m_p3 = _create_message_with_receipts(
        db, dm_priya, demo,
        "Nice, ping me once the tests pass.",
        now - timedelta(minutes=18),
        "seed-p-3",
        recipient_ids=[priya.id],
        read_for={priya.id},
    )
    m_p4 = _create_message_with_receipts(
        db, dm_priya, priya,
        "Tests are green now!",
        now - timedelta(minutes=6),
        "seed-p-4",
        recipient_ids=[demo.id],
        delivered_for={demo.id},
    )
    m_p5 = _create_message_with_receipts(
        db, dm_priya, priya,
        "Also want to grab coffee after class?",
        now - timedelta(minutes=4),
        "seed-p-5",
        recipient_ids=[demo.id],
        delivered_for={demo.id},
    )
    db.add_all(
        [
            ConversationMember(
                conversation_id=dm_priya.id,
                user_id=demo.id,
                role="member",
                last_read_message_id=m_p3.id,
            ),
            ConversationMember(
                conversation_id=dm_priya.id,
                user_id=priya.id,
                role="member",
                last_read_message_id=m_p5.id,
            ),
        ]
    )

    # 4. Direct chat 2: Demo <-> Rohan (last outgoing msg is 'delivered')
    dm_rohan = Conversation(
        type="direct",
        direct_key=f"{min(demo.id, rohan.id)}:{max(demo.id, rohan.id)}",
        created_by=rohan.id,
        created_at=now - timedelta(days=2),
        last_activity_at=now - timedelta(minutes=30),
    )
    db.add(dm_rohan)
    db.flush()

    m_r1 = _create_message_with_receipts(
        db, dm_rohan, rohan,
        "Did you push the Signal backend branch?",
        now - timedelta(days=1, hours=5),
        "seed-r-1",
        recipient_ids=[demo.id],
        read_for={demo.id},
    )
    m_r2 = _create_message_with_receipts(
        db, dm_rohan, demo,
        "Yep, Phase 1 is pushed and tested!",
        now - timedelta(days=1, hours=4, minutes=45),
        "seed-r-2",
        recipient_ids=[rohan.id],
        read_for={rohan.id},
    )
    m_r3 = _create_message_with_receipts(
        db, dm_rohan, demo,
        "Check Swagger docs when you get a minute.",
        now - timedelta(minutes=30),
        "seed-r-3",
        recipient_ids=[rohan.id],
        delivered_for={rohan.id},
    )
    db.add_all(
        [
            ConversationMember(
                conversation_id=dm_rohan.id,
                user_id=demo.id,
                role="member",
                last_read_message_id=m_r3.id,
            ),
            ConversationMember(
                conversation_id=dm_rohan.id,
                user_id=rohan.id,
                role="member",
                last_read_message_id=m_r2.id,
            ),
        ]
    )

    # 5. Direct chat 3: Demo <-> Maya (last outgoing msg is 'sent')
    dm_maya = Conversation(
        type="direct",
        direct_key=f"{min(demo.id, maya.id)}:{max(demo.id, maya.id)}",
        created_by=maya.id,
        created_at=now - timedelta(days=1),
        last_activity_at=now - timedelta(hours=1, minutes=20),
    )
    db.add(dm_maya)
    db.flush()

    m_m1 = _create_message_with_receipts(
        db, dm_maya, maya,
        "Sending you the Signal UI color palette shortly.",
        now - timedelta(hours=2),
        "seed-m-1",
        recipient_ids=[demo.id],
        read_for={demo.id},
    )
    m_m2 = _create_message_with_receipts(
        db, dm_maya, demo,
        "Sounds good, thank you!",
        now - timedelta(hours=1, minutes=20),
        "seed-m-2",
        recipient_ids=[maya.id],
    )
    db.add_all(
        [
            ConversationMember(
                conversation_id=dm_maya.id,
                user_id=demo.id,
                role="member",
                last_read_message_id=m_m2.id,
            ),
            ConversationMember(
                conversation_id=dm_maya.id,
                user_id=maya.id,
                role="member",
                last_read_message_id=m_m1.id,
            ),
        ]
    )

    # 6. Direct chat 4: Demo <-> Kabir (1 unread incoming message)
    dm_kabir = Conversation(
        type="direct",
        direct_key=f"{min(demo.id, kabir.id)}:{max(demo.id, kabir.id)}",
        created_by=kabir.id,
        created_at=now - timedelta(hours=4),
        last_activity_at=now - timedelta(minutes=45),
    )
    db.add(dm_kabir)
    db.flush()

    m_k1 = _create_message_with_receipts(
        db, dm_kabir, kabir,
        "Are you joining the study session at 5?",
        now - timedelta(minutes=45),
        "seed-k-1",
        recipient_ids=[demo.id],
        delivered_for={demo.id},
    )
    db.add_all(
        [
            ConversationMember(
                conversation_id=dm_kabir.id,
                user_id=demo.id,
                role="member",
                last_read_message_id=None,
            ),
            ConversationMember(
                conversation_id=dm_kabir.id,
                user_id=kabir.id,
                role="member",
                last_read_message_id=m_k1.id,
            ),
        ]
    )

    # 7. Group 1: CS Study Group (Demo user is admin; 1 unread message)
    grp_study = Conversation(
        type="group",
        name="CS Study Group",
        created_by=demo.id,
        created_at=now - timedelta(days=3),
        last_activity_at=now - timedelta(minutes=12),
    )
    db.add(grp_study)
    db.flush()

    _create_message_with_receipts(
        db, grp_study, None,
        "Aryan Sharma created the group",
        now - timedelta(days=3),
        "seed-g1-sys",
        msg_type="system",
    )
    m_g1_1 = _create_message_with_receipts(
        db, grp_study, demo,
        "Welcome everyone! Let's share OS notes here.",
        now - timedelta(days=1, hours=1),
        "seed-g1-1",
        recipient_ids=[priya.id, rohan.id, maya.id],
        read_for={priya.id, rohan.id, maya.id},
    )
    m_g1_2 = _create_message_with_receipts(
        db, grp_study, priya,
        "Uploaded the scheduling slides.",
        now - timedelta(minutes=15),
        "seed-g1-2",
        recipient_ids=[demo.id, rohan.id, maya.id],
        read_for={demo.id, rohan.id},
        delivered_for={maya.id},
    )
    m_g1_3 = _create_message_with_receipts(
        db, grp_study, maya,
        "Thanks Priya! Checking them now.",
        now - timedelta(minutes=12),
        "seed-g1-3",
        recipient_ids=[demo.id, priya.id, rohan.id],
        delivered_for={demo.id, priya.id, rohan.id},
    )
    db.add_all(
        [
            ConversationMember(
                conversation_id=grp_study.id,
                user_id=demo.id,
                role="admin",
                last_read_message_id=m_g1_2.id,
            ),
            ConversationMember(
                conversation_id=grp_study.id,
                user_id=priya.id,
                role="member",
                last_read_message_id=m_g1_2.id,
            ),
            ConversationMember(
                conversation_id=grp_study.id,
                user_id=rohan.id,
                role="member",
                last_read_message_id=m_g1_2.id,
            ),
            ConversationMember(
                conversation_id=grp_study.id,
                user_id=maya.id,
                role="member",
                last_read_message_id=m_g1_3.id,
            ),
        ]
    )

    # 8. Group 2: Weekend Hackathon (Priya is admin; all read by Demo)
    grp_hack = Conversation(
        type="group",
        name="Weekend Hackathon",
        created_by=priya.id,
        created_at=now - timedelta(days=2),
        last_activity_at=now - timedelta(hours=3),
    )
    db.add(grp_hack)
    db.flush()

    _create_message_with_receipts(
        db, grp_hack, None,
        "Priya Nair created the group",
        now - timedelta(days=2),
        "seed-g2-sys",
        msg_type="system",
    )
    m_g2_1 = _create_message_with_receipts(
        db, grp_hack, priya,
        "Idea pitch starts Saturday at 9 AM!",
        now - timedelta(hours=4),
        "seed-g2-1",
        recipient_ids=[demo.id, kabir.id, sneha.id],
        read_for={demo.id, kabir.id, sneha.id},
    )
    m_g2_2 = _create_message_with_receipts(
        db, grp_hack, demo,
        "I can handle the FastAPI + WebSocket backend.",
        now - timedelta(hours=3),
        "seed-g2-2",
        recipient_ids=[priya.id, kabir.id, sneha.id],
        read_for={priya.id, kabir.id},
        delivered_for={sneha.id},
    )
    db.add_all(
        [
            ConversationMember(
                conversation_id=grp_hack.id,
                user_id=priya.id,
                role="admin",
                last_read_message_id=m_g2_2.id,
            ),
            ConversationMember(
                conversation_id=grp_hack.id,
                user_id=demo.id,
                role="member",
                last_read_message_id=m_g2_2.id,
            ),
            ConversationMember(
                conversation_id=grp_hack.id,
                user_id=kabir.id,
                role="member",
                last_read_message_id=m_g2_2.id,
            ),
            ConversationMember(
                conversation_id=grp_hack.id,
                user_id=sneha.id,
                role="member",
                last_read_message_id=m_g2_1.id,
            ),
        ]
    )

    db.commit()
    return True
