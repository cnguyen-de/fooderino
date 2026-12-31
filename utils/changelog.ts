export interface Change {
  title: string;
  text: string;
}
/** What one day's release brought, in words for the people using the app. */
export interface Release {
  /** YYYY-MM-DD */
  date: string;
  added?: readonly Change[];
  improved?: readonly Change[];
  fixed?: readonly Change[];
}

/** Shown on /changelog, newest first. Written by hand: leave out what nobody using the app would notice. */
export const CHANGELOG: readonly Release[] = [
  {
    date: '2026-12-31',
    added: [
      {
        title: 'Staples',
        text: 'For things you always need but never count, such as garlic or ginger. Turn on Staple in the item’s details: it is then either at home or not. Tap its check mark when it is used up and it goes on your shopping list.'
      },
      {
        title: 'Recurring items',
        text: 'For things you replace on a schedule, such as monthly contact lenses. Pick a date under Recurring in the item’s details: on that day the old one is removed and the item goes on your shopping list. It shows under Probably need a few days before.'
      },
      { title: 'Swipe between tabs', text: 'Swipe left or right to move between Home, Shopping and Cook.' }
    ],
    improved: [{ title: 'Search', text: 'Items you have at home come first in the results. In Shopping, items that ran out come first. Accents you type now count: “bò” no longer finds “bột”, while “bo” still finds both.' }]
  },
  {
    date: '2026-12-22',
    added: [
      {
        title: 'Good imports in Seasons',
        text: 'Produce also counts as good when shops get plenty of it from elsewhere, such as tomatoes from Spain in December.'
      },
      {
        title: 'Best-before when you unpack',
        text: 'Each item in the bag shows the date it will get. Tap a date to change it before it goes home.'
      },
      {
        title: 'Send an invite',
        text: 'Share your household link straight to a chat with your phone’s own share menu.'
      },
      {
        title: 'Offline sign',
        text: 'A cloud appears at the top when you are offline or sync is delayed. Your changes stay saved on your device.'
      },
      { title: 'What’s new', text: 'This page. Find it next to Settings.' }
    ],
    improved: [
      {
        title: 'Item details',
        text: 'The amounts at home and to buy come first. Everything else is folded away until you need it.'
      },
      {
        title: 'Fewer taps at home and in the shop',
        text: 'Press Enter to add what you typed. Quick picks stay in place while you tap, so you don’t hit the wrong item.'
      },
      {
        title: 'Cooking',
        text: 'Suggestions name the expiring items a recipe uses up. Your recipes show before you type, those you can cook now first.'
      },
      {
        title: 'Activity',
        text: 'Several quick taps on one item now read as one change, and each kind of change has its own icon.'
      },
      {
        title: 'Easier to read and tap',
        text: 'Darker orange, clearer text in light and dark mode, and larger buttons.'
      }
    ],
    fixed: [
      { title: 'Adding an item', text: 'You can type the name right away, without tapping the field first.' },
      { title: 'Joining a household', text: 'When joining fails, you now see why.' },
      {
        title: 'Edits that could not be saved',
        text: 'You now get a message when this happens. Before, the old version just came back.'
      },
      {
        title: 'Switching accounts',
        text: 'Signing out stops any sync still running, so it can’t mix into the next account.'
      },
      { title: 'Black background', text: 'Home and Shopping no longer turn black behind an open sheet.' }
    ]
  }
];
