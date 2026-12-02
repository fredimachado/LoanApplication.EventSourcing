// The one place that knows how an application travels through the system.
// flow-2d.js and flow-3d.js draw `nodes` and `edges`; flow-page.js asks `routeFor` what to animate.
// Every hop routeFor returns is one of `edges` (renderers look edges up by "from>to").

export const nodes = [
    { id: 'applicants', label: 'Applicants\nAutomated · Simulate', kind: 'producer' },
    { id: 'store', label: 'KurrentDB\nloanRequest-<id>', kind: 'store' },
    { id: 'creditCheck', label: 'Credit Check\nworker', kind: 'worker', group: 'credit-check', subscribesTo: '$et-LoanRequested' },
    { id: 'decision', label: 'Decision Engine\nworker', kind: 'worker', group: 'decision-engine', subscribesTo: '$et-CreditChecked' },
    { id: 'underwriter', label: 'Underwriter\nthis web app', kind: 'human', subscribesTo: '$all catch-up' },
    { id: 'approved', label: 'Approved', kind: 'outcome', tone: 'approved' },
    { id: 'denied', label: 'Denied', kind: 'outcome', tone: 'denied' },
];

// Subscription edges (store → consumer) carry the stream the consumer reads and, for workers, its group.
export const edges = [
    { from: 'applicants', to: 'store' },
    { from: 'store', to: 'creditCheck', label: ['$et-LoanRequested', 'group credit-check'] },
    { from: 'creditCheck', to: 'store' },
    { from: 'store', to: 'decision', label: ['$et-CreditChecked', 'group decision-engine'] },
    { from: 'decision', to: 'store' },
    { from: 'store', to: 'underwriter', label: ['$all catch-up', 'read model'] },
    { from: 'underwriter', to: 'store' },
    { from: 'store', to: 'approved' },
    { from: 'store', to: 'denied' },
];

export const edgeKey = (from, to) => `${from}>${to}`;

export function streamName(id) {
    return `loanRequest-${id.replaceAll('-', '')}`;
}

// application is the LoanApplicationView sent with the event, so it is the state right after that event.
// Returns null for an event type the flow does not show.
export function routeFor(eventType, application) {
    const stream = `${streamName(application.id).slice(0, 20)}…`;
    const score = application.creditScore;
    const manual = application.decisionType === 'Manual';

    switch (eventType) {
        case 'LoanRequested':
            return {
                hops: [['applicants', 'store'], ['store', 'creditCheck']],
                caption: `LoanRequested is appended to a new stream (${stream}). The $by_event_type projection links it into $et-LoanRequested, and the credit-check group hands it to Credit Check.`,
            };
        case 'CreditChecked':
            return {
                hops: [['creditCheck', 'store'], ['store', 'decision']],
                caption: `Credit Check appends CreditChecked with score ${score}. It lands in $et-CreditChecked, and the decision-engine group hands it to the Decision Engine.`,
            };
        case 'ManualApprovalRequired':
            return {
                hops: [['decision', 'store'], ['store', 'underwriter']],
                caption: `Score ${score} is in the 5–6 band, so the Decision Engine appends ManualApprovalRequired. The web app's catch-up subscription picks it up: waiting for a human.`,
            };
        case 'LoanApproved':
            return manual
                ? {
                    hops: [['underwriter', 'store'], ['store', 'approved']],
                    caption: `${application.decidedBy} approves it. The web app appends LoanApproved (Manual), expecting the stream to be at the revision it last saw.`,
                }
                : {
                    hops: [['decision', 'store'], ['store', 'approved']],
                    caption: `Score ${score} is 7 or more, so the Decision Engine appends LoanApproved (Automatic).`,
                };
        case 'LoanDenied':
            return manual
                ? {
                    hops: [['underwriter', 'store'], ['store', 'denied']],
                    caption: `${application.decidedBy} denies it. The web app appends LoanDenied (Manual), expecting the stream to be at the revision it last saw.`,
                }
                : {
                    hops: [['decision', 'store'], ['store', 'denied']],
                    caption: `Score ${score} is 4 or less, so the Decision Engine appends LoanDenied (Automatic).`,
                };
        default:
            return null;
    }
}
