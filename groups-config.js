/* Jarful groups: which Firebase project the groups use.
   Paste the web app's config from the Firebase console here, in place of null (Project settings > General >
   Your apps > Web app > SDK setup and configuration > Config). It looks like this:

     window.JARFUL_FIREBASE = {
       apiKey: '...', authDomain: '....firebaseapp.com', projectId: '...',
       storageBucket: '....firebasestorage.app', messagingSenderId: '...', appId: '...'
     };

   These values aren't secret: every web app that uses Firebase sends them to the browser. What keeps groups private
   is the rules in firestore.rules. While this is null, the Groups tab stays hidden and nothing is sent anywhere. */
window.JARFUL_FIREBASE = null;
