package io.redback.managers.reportmanager;

import java.util.Arrays;
import java.util.Base64;
import java.util.List;

import javax.mail.internet.InternetAddress;

import io.firebus.logging.Logger;
import io.redback.exceptions.RedbackException;
import io.redback.security.Session;
import io.redback.utils.Email;
import io.redback.utils.EmailAttachment;
import io.redback.utils.ReportFilter;

public class ReportAsyncProducer extends Thread {
	protected ReportManager manager;
	protected Session session;
	protected String name;
	protected List<ReportFilter> filters; 
	protected InternetAddress address;
	
	public ReportAsyncProducer(ReportManager m, Session s, String n, List<ReportFilter> f, String e) throws RedbackException {
		manager = m;
		session = s;
		name = n;
		filters = f;
		try {
			address = new InternetAddress(e);
		} catch(Exception err) {
			throw new RedbackException("Error in email address", err);
		}
	}
	
	public void run() {
		try {
			ProducedReport report = manager.produce(session, name, filters);
			if(report != null) {
				String b64 = new String(Base64.getEncoder().encode(report.bytes));
				EmailAttachment attachement = new EmailAttachment(b64, report.filename, report.mime);				
				Email email = new Email(new InternetAddress[] {address}, null, report.filename, "Please find attached the requested report", Arrays.asList(new EmailAttachment[] {attachement}));
				manager.getNotificationClient().sendEmail(session, email);
				Logger.info("rb.report.async", "Report " + name + " produced");
			} else {
				Logger.warning("rb.report.async", "Report not produced");
			}
		} catch(Exception e) {
			Logger.severe("rb.report.async", e);
		}
	}

}
