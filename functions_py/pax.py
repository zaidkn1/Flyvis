"""Who is travelling: adults, children (2-11 years) and infants (under 2, on an adult's lap, no seat).

One small value passed through the search, the saved fares, the markup, the fare check and the booking engine, so a
party is priced the way TripJack prices it: each passenger type has its own fare, and the party total is
adults x adult fare + children x child fare + infants x infant fare (checked against TripJack's own replies for a
5 adult + 3 child + 2 infant booking, 15 Nov 2026).

An int stands for "this many adults", which is what every caller used before children and infants existed.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Optional

MAX_SEATS = 9          # TripJack: adults + children can't be more than 9 in one booking


@dataclass(frozen=True)
class Pax:
    adults: int = 1
    children: int = 0
    infants: int = 0

    @staticmethod
    def of(x: Any) -> "Pax":
        if isinstance(x, Pax):
            return x
        if isinstance(x, dict):
            return Pax(int(x.get("adults") or 0), int(x.get("children") or 0), int(x.get("infants") or 0))
        return Pax(int(x or 1))

    @property
    def seats(self) -> int:
        """Travellers who need a seat (infants sit on an adult's lap)."""
        return self.adults + self.children

    @property
    def total(self) -> int:
        return self.adults + self.children + self.infants

    @property
    def tag(self) -> str:
        """For saved-fare ids: '2A' for adults only (as before), '2A1C1I' with children / infants."""
        return f"{self.adults}A" + (f"{self.children}C" if self.children else "") + (f"{self.infants}I" if self.infants else "")

    @property
    def key(self) -> str:
        """For review ids: '2' for adults only (as before), '2A1C1I' with children / infants."""
        return str(self.adults) if not (self.children or self.infants) else self.tag

    def info(self) -> Dict[str, str]:
        """TripJack's paxInfo."""
        return {"ADULT": str(self.adults), "CHILD": str(self.children), "INFANT": str(self.infants)}

    def counts(self) -> Dict[str, int]:
        return {"adults": self.adults, "children": self.children, "infants": self.infants}

    def problem(self) -> Optional[str]:
        """What is wrong with this party, in words for the customer, or None."""
        if not 1 <= self.adults <= MAX_SEATS:
            return f"Adults must be between 1 and {MAX_SEATS}."
        if self.children < 0 or self.infants < 0:
            return "Children and infants can't be negative."
        if self.seats > MAX_SEATS:
            return f"Adults and children together can be at most {MAX_SEATS}."
        if self.infants > self.adults:
            return "Each infant needs an adult: there can't be more infants than adults."
        return None
