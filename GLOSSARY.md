# Flyvo

Flyvo sells flights at a price the customer locks in when they pay, then books the ticket with TripJack, covering any rise in TripJack's price itself and sharing part of any drop with the customer as **Flyvo Credits**.

## Language

### Prices

**Price at payment**:
TripJack's total for the whole party at the moment the customer paid, without Flyvo's **Markup** or the **Smart Booking fee**.
_Avoid_: cost, cost total, amount paid, fare secured

**Markup**:
What Flyvo adds on top of TripJack's price before showing it to the customer; never shown to the customer, on its own or as a difference they could work out.
_Avoid_: margin, cushion, markup fee

**Customer price**:
The ticket price the customer sees and pays: the **Price at payment** plus the **Markup**, as one number.
_Avoid_: fare secured, amount, total price

**Smart Booking fee**:
A separate fee for a Smart Booking, shown to the customer as its own line next to the **Customer price**.
_Avoid_: service charge, convenience fee

**Price rise**:
TripJack's price now minus the **Price at payment**; negative when the price has dropped.
_Avoid_: change, surge, delta

**Flyvo covered**:
The **Price rise** Flyvo absorbed when the ticket was booked; never negative.
_Avoid_: shortfall, absorbed amount, top-up

**Customer saving**:
What the customer is told they saved: what the **Customer price** would be today minus what they paid. It never reveals TripJack's price or the **Markup**.
_Avoid_: savings, Flyvo covered (that is the team's figure)

**Price at payment unknown**:
A booking with no recorded **Price at payment**; the team decides how to book it, and it earns no automatic **Flyvo Credits**.
_Avoid_: legacy booking, missing quote
