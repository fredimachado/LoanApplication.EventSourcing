using LoanApplication.EventSourcing.Shared.Events;

namespace LoanApplication.EventSourcing.Underwriting.WebApp.Applications;

// Fictional applicants for the "Simulate application" action.
public static class SampleApplicants
{
    public static readonly IReadOnlyList<LoanRequested.CustomerInformation> All =
    [
        new("Olivia Harper", "3141592653", new("12 Wattle Street", "Brisbane", "Queensland")),
        new("Liam O'Connor", "2718281828", new("48 Harbour Road", "Sydney", "New South Wales")),
        new("Mia Tanaka", "1618033988", new("7 Collins Lane", "Melbourne", "Victoria")),
        new("Noah Fitzgerald", "1414213562", new("230 Hay Street", "Perth", "Western Australia")),
        new("Ava Kowalski", "1732050807", new("9 Rundle Mall", "Adelaide", "South Australia")),
        new("Jack Nguyen", "2236067977", new("15 Salamanca Place", "Hobart", "Tasmania")),
        new("Isla Robertson", "2645751311", new("3 Mitchell Street", "Darwin", "Northern Territory")),
        new("Ethan Clarke", "3316624790", new("61 Northbourne Avenue", "Canberra", "Australian Capital Territory"))
    ];
}
