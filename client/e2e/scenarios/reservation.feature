# Acceptance scenarios for the CampusHub React client running against the Express API.
# Labels, buttons and messages match the current UI. The Background data and accounts are what
# src/test/e2e-server.ts seeds for the Playwright E2E run (all with the same test password).

Feature: Campus Resource Reservation Engine
  As a student on a campus that uses CampusHub
  I want to sign in, find campus resources and reserve them for a time window
  So that I can use a room, lab or piece of equipment without clashing with anyone else

  Background:
    Given the following resources exist:
      | tenant   | name              | type      | location      | availability |
      | tenant-a | Study Room 101    | ROOM      | Snell Library | Available    |
      | tenant-a | 3D Printer        | EQUIPMENT | Makerspace    | Available    |
      | tenant-a | Chemistry Lab     | LAB       | Mugar Hall    | Unavailable  |
      | tenant-b | Other Tenant Room | ROOM      | Elsewhere     | Available    |
    And the following student accounts exist:
      | tenant   | username  |
      | tenant-a | student-1 |
      | tenant-a | student-2 |
      | tenant-b | student-1 |

  Rule: Students must sign in

    @auth
    Scenario: A visitor sees only the sign-in form
      When a visitor opens the CampusHub home page
      Then they should see the "Sign in" form
      And they should not see any resources

    @auth
    Scenario: A wrong password is rejected without revealing any data
      When a visitor signs in as "student-1" of tenant "tenant-a" with a wrong password
      Then they should see the error "Invalid tenant, username or password."
      And they should not see any resources

    @auth
    Scenario: Signing out returns to the sign-in form
      Given "student-1" of tenant "tenant-a" is signed in
      When they click "Sign out"
      Then they should see the "Sign in" form
      And they should not see any resources

  Rule: Students can browse and filter their campus resources

    Background:
      Given "student-1" of tenant "tenant-a" is signed in

    @smoke
    Scenario: Student sees every resource on their campus
      Then they should see the resources "3D Printer", "Chemistry Lab" and "Study Room 101" in that order
      And "Chemistry Lab" should be marked "Unavailable"

    Scenario Outline: Student filters resources by type
      When they filter resources by type "<type>"
      Then they should see only the resource "<resource>"

      Examples:
        | type      | resource       |
        | ROOM      | Study Room 101 |
        | EQUIPMENT | 3D Printer     |
        | LAB       | Chemistry Lab  |

    Scenario: Student cannot book an unavailable resource
      Then the "Book" button for "Chemistry Lab" should be disabled

  Rule: Students can reserve an available resource for a future time window

    Background:
      Given "student-1" of tenant "tenant-a" is signed in

    @smoke @booking
    Scenario: Student successfully reserves an available study room
      When they filter resources by type "ROOM"
      And they click "Book" on "Study Room 101"
      And they enter a start time of "tomorrow 10:00" and an end time of "tomorrow 11:00"
      And they click "Confirm booking"
      Then the booking form should close
      And their "My bookings" list should show a "PENDING" reservation from "tomorrow 10:00" to "tomorrow 11:00"

    @booking
    Scenario: Student books back-to-back with an existing reservation
      Given "Study Room 101" is already reserved by "student-2" from "tomorrow 10:00" to "tomorrow 11:00"
      When they reserve "Study Room 101" from "tomorrow 11:00" to "tomorrow 12:00"
      Then their "My bookings" list should show a "PENDING" reservation from "tomorrow 11:00" to "tomorrow 12:00"

    @validation
    Scenario Outline: Student is told what is wrong with an invalid time window
      When they click "Book" on "Study Room 101"
      And they enter a start time of "<start>" and an end time of "<end>"
      And they click "Confirm booking"
      Then they should see the error "<message>"
      And the booking form should stay open
      And no reservation should be created

      Examples:
        | start           | end             | message                                    |
        |                 |                 | Start time and end time are both required. |
        | yesterday 10:00 | yesterday 11:00 | Start time must be in the future.          |
        | tomorrow 11:00  | tomorrow 10:00  | Start time must be before end time.        |
        | tomorrow 10:00  | tomorrow 10:00  | Start time must be before end time.        |

  Rule: A resource cannot be double-booked

    Background:
      Given "student-1" of tenant "tenant-a" is signed in

    @conflict
    Scenario: Student receives a conflict alert on an exact double-booking
      Given "3D Printer" is already reserved by "student-2" from "tomorrow 14:00" to "tomorrow 15:00"
      When they reserve "3D Printer" from "tomorrow 14:00" to "tomorrow 15:00"
      Then they should see the error "This resource is already reserved for the selected time window."
      And the booking form should stay open
      And no reservation should be added to their "My bookings" list

    @conflict
    Scenario: Student receives a conflict alert on a partially overlapping booking
      Given "3D Printer" is already reserved by "student-2" from "tomorrow 14:00" to "tomorrow 15:00"
      When they reserve "3D Printer" from "tomorrow 14:30" to "tomorrow 15:30"
      Then they should see the error "This resource is already reserved for the selected time window."
      And no reservation should be added to their "My bookings" list

    @conflict
    Scenario: A cancelled reservation frees its time window
      Given "Study Room 101" was reserved by "student-2" from "tomorrow 10:00" to "tomorrow 11:00" and then cancelled
      When they reserve "Study Room 101" from "tomorrow 10:00" to "tomorrow 11:00"
      Then their "My bookings" list should show a "PENDING" reservation from "tomorrow 10:00" to "tomorrow 11:00"

  Rule: Students can manage their own reservations

    Background:
      Given "student-1" of tenant "tenant-a" is signed in

    Scenario: Student with no reservations sees an empty list
      Then their "My bookings" list should say "You have no bookings yet."

    @booking
    Scenario: Student cancels a reservation
      Given they have reserved "Study Room 101" from "tomorrow 10:00" to "tomorrow 11:00"
      When they click "Cancel reservation" on that booking
      Then that booking should show the status "CANCELLED"
      And its "Cancel reservation" button should be disabled

  Rule: Each campus only sees its own data

    @tenant-isolation
    Scenario: Student does not see another campus's resources
      Given "student-1" of tenant "tenant-a" is signed in
      Then they should not see the resource "Other Tenant Room"

    @tenant-isolation
    Scenario: A student of another campus sees only that campus's resources
      Given "student-1" of tenant "tenant-b" is signed in
      Then they should see only the resource "Other Tenant Room"

    @tenant-isolation
    Scenario: Reservations from another campus are not visible
      Given user "student-1" of tenant "tenant-b" has reserved "Other Tenant Room" from "tomorrow 10:00" to "tomorrow 11:00"
      And "student-1" of tenant "tenant-a" is signed in
      Then their "My bookings" list should say "You have no bookings yet."
