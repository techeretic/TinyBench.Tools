/** Alt Text Generator. The descriptions themselves are written by the model, in English only. */
export default {
  /** Shown in every language but English. */
  english: '<b>The descriptions are in English only.</b> The model can’t write alt text in other languages, so translate it before you use it on a page in another language.',
  longer: 'Longer description',
  tags: 'Keyword tags',
  drop: 'Drop images, or <u>browse</u>',
  skipped: 'Some files were not images and were skipped.',
  describe: { one: 'Describe image', other: 'Describe images' },
  // While it works, and after
  starting: 'Starting the image description model…',
  notStarted: 'The image description model could not start.',
  progress: 'Describing images',
  waiting: 'Waiting',
  working: 'Describing…',
  /** {reason} comes from the browser or the model. */
  unreadable: 'Couldn’t read this image: {reason}',
  done: { one: '{n} image described in {seconds} s, on this device.', other: '{n} images described in {seconds} s, on this device.' },
  doneStopped: { one: '{n} image described in {seconds} s, on this device. Stopped.', other: '{n} images described in {seconds} s, on this device. Stopped.' },
  // Each result
  altText: 'Alt text',
  copyAlt: 'Copy alt text',
  /** {tag} is the HTML tag <img>. */
  copyImg: 'Copy {tag} tag',
  /** {tag} is a keyword, in English. */
  copyTag: 'Copy tag {tag}',
  about: 'Image description: an open 230-million-parameter vision-language model (MIT), run on this device. AI descriptions can miss or misread details: check alt text before you publish it, and add what matters in context, such as names or text in the image.',
} as const;
